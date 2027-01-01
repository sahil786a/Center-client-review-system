import { mockActivity, adminActor } from "../activity-fixture.js";
import jwt from "jsonwebtoken";
import mongoose, { type ClientSession, Types } from "mongoose";
import request from "supertest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { Admin, Session } from "../../src/modules/auth/models.js";
import { Client } from "../../src/modules/clients/model.js";
import { replaceInventory } from "../../src/modules/imports/replace.js";
import { Category, ImportBatch, ReviewDraft } from "../../src/modules/imports/models.js";
import { PromptEvent } from "../../src/modules/inventory/event.js";
import { markPromptUsed, resetInventory, updateCategory } from "../../src/modules/inventory/service.js";
import { Notification } from "../../src/modules/notifications/model.js";
import { startReconciliation } from "../../src/modules/notifications/reconcile.js";
import { syncAlert } from "../../src/modules/notifications/service.js";

vi.mock("../../src/config/logger.js", async () => {
  const { pino } = await import("pino");
  return { logger: pino({ enabled: false }) };
});

const origin = "https://admin.example";
const secret = crypto.randomUUID();
const app = createApp({ NODE_ENV: "test", JWT_SECRET: secret, CORS_ORIGIN: origin,
  PUBLIC_FRONTEND_URL: "https://public.example" });
const base = "/api/v1/admin/notifications";
const clientId = new Types.ObjectId();
const batchId = new Types.ObjectId();
const category = { _id: new Types.ObjectId(), categoryId: "service" };
const client = { _id: clientId, activeImportBatchId: batchId, status: "ACTIVE", inventoryEpoch: 0,
  publicId: crypto.randomUUID(), businessName: "Sample", googleReviewUrl: "https://g.page/r/sample/review" };
const alert = { _id: new Types.ObjectId(), clientId, type: "INVENTORY_LOW", severity: "WARNING",
  availableCount: 1, message: "Low", status: "ACTIVE", readAt: new Date(), resolvedAt: null };
const updated = { acknowledged: true, matchedCount: 1, modifiedCount: 1, upsertedCount: 0, upsertedId: null };
const cursor = (rows: unknown[]) => ({ toArray: async () => rows }) as never;
// Mongoose clones plain option objects. Use an instance like the driver session.
class TestSession {}
const session = new TestSession() as ClientSession;
const get = (suffix = "") => request(app).get(base + suffix).set(headers);
const patch = (suffix: string) => request(app).patch(base + suffix).set(headers);
let headers: Record<string, string>;

beforeEach(() => {
  mockActivity();
  vi.spyOn(ReviewDraft.collection, "aggregate").mockReturnValue(cursor([{ _id: "service", total: 1, used: 0 }]));
  const token = jwt.sign({ sid: crypto.randomUUID(), sub: "super-admin" }, secret,
    { audience: "access", issuer: "ccrs", expiresIn: 60 });
  headers = { Cookie: "access=" + token, Origin: origin, "X-CSRF-Protection": "1" };
  vi.spyOn(Session.collection, "findOne").mockResolvedValue({ _id: "session" });
  vi.spyOn(Admin.collection, "findOne").mockResolvedValue({ _id: "super-admin", role: "SUPER_ADMIN" });
  vi.spyOn(mongoose.connection, "transaction").mockImplementation(work => work(session));
  vi.spyOn(Client.collection, "findOne").mockResolvedValue(client);
  vi.spyOn(Client.collection, "findOneAndUpdate").mockResolvedValue(client);
  vi.spyOn(Client.collection, "updateOne").mockResolvedValue(updated);
  vi.spyOn(Category.collection, "find").mockReturnValue(cursor([category]));
  vi.spyOn(ReviewDraft.collection, "countDocuments").mockResolvedValue(1);
  vi.spyOn(Notification.collection, "findOne").mockResolvedValue(null);
  vi.spyOn(Notification.collection, "insertOne").mockImplementation(async doc =>
    ({ acknowledged: true, insertedId: doc._id! }));
  vi.spyOn(Notification.collection, "updateOne").mockResolvedValue(updated);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it.each([[101, null], [100, "WARNING"], [1, "WARNING"], [0, "CRITICAL"]] as const)(
  "evaluates %i available prompts against the active batch", async (count, severity) => {
    vi.mocked(ReviewDraft.collection.countDocuments).mockResolvedValue(count);
    await syncAlert(clientId, session);
    expect(ReviewDraft.collection.countDocuments).toHaveBeenCalledWith({
      clientId, batchId, isUsed: false, category: { $in: ["service"] },
    }, expect.objectContaining({ session }));
    if (!severity) expect(Notification.collection.insertOne).not.toHaveBeenCalled();
    else expect(Notification.collection.insertOne).toHaveBeenCalledWith(
      expect.objectContaining({ clientId, severity, status: "ACTIVE", readAt: null, availableCount: count,
        type: count ? "INVENTORY_LOW" : "INVENTORY_EXHAUSTED" }), expect.objectContaining({ session }));
  });

it("enforces active uniqueness and leaves unchanged alerts untouched", async () => {
  expect(Notification.schema.indexes()).toContainEqual([{ clientId: 1 },
    expect.objectContaining({ unique: true, partialFilterExpression: { status: "ACTIVE" } })]);
  vi.mocked(Notification.collection.findOne).mockResolvedValue(alert);
  await syncAlert(clientId, session);
  expect(Notification.collection.updateOne).not.toHaveBeenCalled();
  expect(Notification.collection.insertOne).not.toHaveBeenCalled();
});

it("updates counts without losing readAt, reopens on escalation and resolves on recovery", async () => {
  vi.mocked(Notification.collection.findOne).mockResolvedValue(alert);
  const count = vi.mocked(ReviewDraft.collection.countDocuments);
  count.mockResolvedValueOnce(50).mockResolvedValueOnce(0).mockResolvedValueOnce(101);
  for (let i = 0; i < 3; i++) await syncAlert(clientId, session);
  const calls = vi.mocked(Notification.collection.updateOne).mock.calls;
  expect(calls[0]![1]).toMatchObject({ $set: { availableCount: 50, severity: "WARNING" } });
  expect(calls[0]![1]).not.toHaveProperty("$set.readAt");
  expect(calls[1]![1]).toMatchObject({ $set: { type: "INVENTORY_EXHAUSTED", severity: "CRITICAL", readAt: null } });
  expect(calls[2]![1]).toMatchObject({ $set: { status: "RESOLVED", resolvedAt: expect.any(Date) } });
  for (const [filter,,options] of calls) {
    expect(filter).toEqual({ clientId, status: "ACTIVE" });
    expect(options?.session).toBe(session);
  }
  expect(Notification.collection.insertOne).not.toHaveBeenCalled();
});

it("suppresses missing inventory, exposes live admin warnings and keeps public profiles private", async () => {
  const details = () => request(app).get("/api/v1/admin/clients/" + clientId).set(headers).expect(200);
  vi.mocked(Client.collection.findOne).mockResolvedValue({ ...client, activeImportBatchId: null });
  await syncAlert(clientId, session);
  expect(Notification.collection.insertOne).not.toHaveBeenCalled();
  expect((await details()).body.client).toMatchObject({ inventoryState: "NOT_IMPORTED", inventoryWarning: null });
  vi.mocked(Client.collection.findOne).mockResolvedValue(client);
  expect((await details()).body.client).toMatchObject({
    inventoryState: "LOW", inventoryWarning: { severity: "WARNING", availableCount: 1 },
  });
  vi.mocked(Category.collection.find).mockReturnValue(cursor([]));
  expect((await details()).body.client.inventoryState).toBe("EXHAUSTED");
  vi.mocked(ReviewDraft.collection.aggregate).mockReturnValue(cursor([]));
  const res = await request(app).get("/api/v1/public/clients/" + client.publicId).expect(200);
  expect(res.body).toEqual({ businessName: client.businessName, googleReviewUrl: client.googleReviewUrl,
    logoUrl: null, availability: "DIRECT_ONLY" });
  await request(app).get("/api/v1/public/notifications").expect(404);
});

it("resolves on deactivation or archive and rechecks availability on reactivation", async () => {
  const path = "/api/v1/admin/clients/" + clientId;
  for (const status of ["INACTIVE", "ACTIVE", "ARCHIVED"]) {
    const row = { ...client, status };
    vi.mocked(Client.collection.findOneAndUpdate).mockResolvedValue(row);
    vi.mocked(Client.collection.findOne).mockResolvedValue(row);
    vi.mocked(Notification.collection.findOne).mockResolvedValue(status === "ACTIVE" ? null : alert);
    if (status === "ARCHIVED") await request(app).delete(path).set(headers).expect(204);
    else await request(app).patch(path + "/status").set(headers).send({ status }).expect(200);
  }
  expect(Notification.collection.insertOne).toHaveBeenCalledOnce();
  expect(Notification.collection.updateOne).toHaveBeenCalledTimes(2);
  expect(ReviewDraft.collection.countDocuments).toHaveBeenCalledOnce();
});

it("recalculates after disabling a category and after resetting usage", async () => {
  vi.spyOn(Category.collection, "findOneAndUpdate").mockResolvedValue({ ...category, enabled: false });
  vi.mocked(Category.collection.find).mockReturnValueOnce(cursor([]));
  await updateCategory(String(clientId), "service", { batchId: String(batchId), enabled: false }, adminActor);
  expect(Notification.collection.insertOne).toHaveBeenCalledWith(
    expect.objectContaining({ severity: "CRITICAL" }), expect.objectContaining({ session }));
  vi.mocked(Notification.collection.findOne).mockResolvedValue(alert);
  vi.mocked(ReviewDraft.collection.countDocuments).mockResolvedValue(101);
  vi.spyOn(ImportBatch.collection, "updateMany").mockResolvedValue(updated);
  vi.spyOn(ReviewDraft.collection, "find").mockReturnValue(cursor([{ draftId: "a" }]));
  vi.spyOn(ReviewDraft.collection, "updateMany").mockResolvedValue(updated);
  vi.spyOn(PromptEvent.collection, "insertOne").mockImplementation(async doc =>
    ({ acknowledged: true, insertedId: doc._id! }));
  await resetInventory(String(clientId), { batchId: String(batchId), epoch: 0, confirm: "RESET" }, adminActor);
  expect(Notification.collection.updateOne).toHaveBeenCalledWith({ clientId, status: "ACTIVE" },
    expect.objectContaining({ $set: expect.objectContaining({ status: "RESOLVED" }) }), expect.objectContaining({ session }));
});

it("only the successful concurrent usage attempt creates an alert", async () => {
  vi.spyOn(Category.collection, "findOne").mockResolvedValue(category);
  vi.spyOn(ReviewDraft.collection, "updateOne").mockResolvedValueOnce(updated)
    .mockResolvedValueOnce({ ...updated, modifiedCount: 0 });
  vi.spyOn(PromptEvent.collection, "insertOne").mockImplementation(async doc =>
    ({ acknowledged: true, insertedId: doc._id! }));
  const use = () => markPromptUsed(String(clientId), { epoch: 0, batchId: String(batchId),
    category: "service", draftId: "a" });
  const outcomes = await Promise.allSettled([use(), use()]);
  expect(outcomes.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect(Notification.collection.insertOne).toHaveBeenCalledOnce();
});

it("runs bounded reconciliation at startup and periodically, then stops", async () => {
  vi.useFakeTimers();
  const clients = vi.spyOn(Client.collection, "find").mockReturnValue(cursor([{ _id: clientId }]));
  const alerts = vi.spyOn(Notification.collection, "find").mockReturnValue(cursor([{ clientId }]));
  const stop = startReconciliation();
  try {
    await vi.advanceTimersByTimeAsync(1);
    expect(Notification.collection.insertOne).toHaveBeenCalledOnce();
    expect(clients.mock.calls[0]![1]).toMatchObject({ limit: 25, sort: { _id: 1 } });
    expect(alerts.mock.calls[0]![0]).toEqual({ status: "ACTIVE" });
    vi.mocked(Notification.collection.findOne).mockResolvedValue(alert);
    await vi.advanceTimersByTimeAsync(60000);
    expect(clients).toHaveBeenCalledTimes(2);
    expect(Client.collection.updateOne).toHaveBeenCalledOnce();
  } finally { await stop(); }
  await vi.advanceTimersByTimeAsync(60000);
  expect(clients).toHaveBeenCalledTimes(2);
});

it("protects all endpoints and validates CSRF, inputs and IDs", async () => {
  for (const call of [request(app).get(base), request(app).get(base + "/summary"),
    request(app).patch(base + "/read-all"), request(app).patch(base + "/" + alert._id + "/read")]) {
    await call.expect(401);
  }
  await patch("/read-all").unset("X-CSRF-Protection").expect(403);
  await patch("/" + alert._id + "/read").set("Origin", "https://other.example").expect(403);
  await patch("/bad/read").expect(400);
  await patch("/read-all").send({ clientId: "bad" }).expect(400);
  for (const query of ["?page=0", "?limit=101", "?clientId=bad", "?severity=other",
    "?status=other", "?readStatus=other", "/summary?unknown=1"]) await get(query).expect(400);
});

it("paginates, filters and summarizes with a typed client reference", async () => {
  const find = vi.spyOn(Notification.collection, "find").mockReturnValue(cursor([{ ...alert, __v: 5 }]));
  vi.spyOn(Notification.collection, "countDocuments").mockResolvedValue(4);
  const query = "?severity=WARNING&status=ACTIVE&readStatus=READ&clientId=" + clientId;
  const response = await get(query + "&page=2&limit=2").expect(200).expect("Cache-Control", /no-store/);
  expect(response.body.pagination).toEqual({ page: 2, limit: 2, total: 4, pages: 2 });
  expect(response.body.notifications[0].id).toBe(String(alert._id));
  expect(response.body.notifications[0].__v).toBeUndefined();
  const filter = { clientId, status: "ACTIVE", severity: "WARNING", readAt: { $ne: null } };
  expect(find.mock.calls[0]![0]).toEqual(filter);
  expect(find.mock.calls[0]![1]).toMatchObject({ skip: 2, limit: 2, sort: { createdAt: -1, _id: -1 } });
  const summary = vi.spyOn(Notification.collection, "aggregate").mockReturnValue(cursor([]));
  expect((await get("/summary" + query).expect(200)).body).toEqual({
    total: 0, active: 0, resolved: 0, unread: 0, critical: 0,
  });
  expect(summary.mock.calls[0]![0]?.[0]).toEqual({ $match: filter });
});

it("marks only unread items and keeps original read timestamps on retries", async () => {
  const route = "/" + alert._id + "/read";
  await patch(route).expect(204);
  expect(Notification.collection.updateOne).toHaveBeenCalledWith({ _id: alert._id, readAt: null },
    expect.objectContaining({ $set: expect.objectContaining({ readAt: expect.any(Date) }) }), expect.anything());
  vi.mocked(Notification.collection.updateOne).mockResolvedValue({ ...updated, matchedCount: 0, modifiedCount: 0 });
  vi.mocked(Notification.collection.findOne).mockResolvedValueOnce(alert);
  await patch(route).expect(204);
  await patch(route).expect(404);
  const all = vi.spyOn(Notification.collection, "updateMany").mockResolvedValue(updated);
  expect((await patch("/read-all?clientId=" + clientId).expect(200)).body).toEqual({ markedRead: 1 });
  expect(all).toHaveBeenCalledWith({ clientId, readAt: null },
    expect.objectContaining({ $set: expect.objectContaining({ readAt: expect.any(Date) }) }), expect.anything());
});

it("rolls back a staged replacement alert when final batch confirmation fails", async () => {
  const committed: unknown[] = [];
  const staged: unknown[] = [];
  vi.mocked(mongoose.connection.transaction).mockImplementation(async work => {
    const result = await work(session);
    committed.push(...staged);
    return result;
  });
  vi.mocked(Notification.collection.insertOne).mockImplementation(async (row, options) => {
    if (options?.session === session) staged.push(row);
    else committed.push(row);
    return { acknowledged: true, insertedId: row._id! };
  });
  vi.spyOn(ImportBatch.collection, "insertOne").mockImplementation(async row => {
    vi.mocked(Client.collection.findOne).mockResolvedValue({ ...client, activeImportBatchId: row._id });
    return { acknowledged: true, insertedId: row._id! };
  });
  for (const model of [Category, ReviewDraft]) {
    vi.spyOn(model.collection, "insertMany").mockResolvedValue({
      acknowledged: true, insertedCount: 1, insertedIds: { 0: new Types.ObjectId() },
    });
  }
  const finish = vi.spyOn(ImportBatch.collection, "updateOne").mockRejectedValueOnce(new Error("abort"))
    .mockResolvedValueOnce(updated);
  await expect(replaceInventory({ _id: clientId }, {
    categories: [{ categoryId: "service", name: "Service" }],
    categoryCounts: [{ categoryId: "service", count: 1 }],
    records: [{ category: "service", draftId: "a", text: "Describe your visit.", language: "english",
      keywords: [], isUsed: false, contentHash: "test" }],
  }, adminActor)).rejects.toThrow("abort");
  expect(staged).toHaveLength(1);
  expect(committed).toHaveLength(0);
  expect(finish.mock.calls[1]![1]).toMatchObject({ $set: { outcome: "FAILED" } });
});
