import { mockActivity, actions } from "../activity-fixture.js";
import * as alerts from "../../src/modules/notifications/service.js";
import jwt from "jsonwebtoken";
import mongoose, { Types, type ClientSession } from "mongoose";
import request from "supertest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { Admin, Session } from "../../src/modules/auth/models.js";
import { Client } from "../../src/modules/clients/model.js";
import { Category, ImportBatch, ReviewDraft } from "../../src/modules/imports/models.js";
import { PromptEvent } from "../../src/modules/inventory/event.js";
import { inventory, markPromptUsed, selectPrompts } from "../../src/modules/inventory/service.js";

vi.mock("../../src/config/logger.js", async () => {
  const { pino } = await import("pino");
  return { logger: pino({ enabled: false }) };
});

const origin = "https://admin.example";
const secret = crypto.randomUUID();
const app = createApp({ NODE_ENV: "test", JWT_SECRET: secret, CORS_ORIGIN: origin,
  PUBLIC_FRONTEND_URL: "https://public.example" });
const clientId = new Types.ObjectId();
const batchId = new Types.ObjectId();
const scope = { clientId, batchId };
const id = clientId.toString();
const version = { batchId: batchId.toString(), epoch: 0 };
const base = "/api/v1/admin/clients/" + id;
const session = {} as ClientSession;
const service = { _id: new Types.ObjectId(), ...scope, categoryId: "service", name: "Service", enabled: true };
const client = { _id: clientId, activeImportBatchId: batchId, status: "ACTIVE", inventoryEpoch: 0 };
const usage = { ...version, category: "service", draftId: "A" };
const confirmation = { ...version, confirm: "RESET" };
const modified = { acknowledged: true, matchedCount: 1, modifiedCount: 1, upsertedCount: 0, upsertedId: null };
const cursor = (rows: unknown[]) => ({ toArray: async () => rows }) as never;
let headers: Record<string, string>;

beforeEach(() => {
  mockActivity();
  vi.spyOn(alerts, "syncAlert").mockResolvedValue(undefined);
  const token = jwt.sign({ sid: crypto.randomUUID(), sub: "super-admin" }, secret,
    { audience: "access", issuer: "ccrs", expiresIn: 60 });
  headers = { Cookie: "access=" + token, Origin: origin, "X-CSRF-Protection": "1" };
  vi.spyOn(Session.collection, "findOne").mockResolvedValue({ _id: "session" });
  vi.spyOn(Admin.collection, "findOne").mockResolvedValue({ _id: "super-admin", role: "SUPER_ADMIN" });
  vi.spyOn(mongoose.connection, "transaction").mockImplementation(work => work(session));
  vi.spyOn(Client.collection, "findOne").mockResolvedValue(client);
  vi.spyOn(Client.collection, "findOneAndUpdate").mockResolvedValue(client);
  vi.spyOn(Category.collection, "find").mockReturnValue(cursor([service]));
  vi.spyOn(Category.collection, "findOne").mockResolvedValue(service);
  vi.spyOn(ReviewDraft.collection, "aggregate").mockReturnValue(cursor([]));
  vi.spyOn(ReviewDraft.collection, "updateOne").mockResolvedValue(modified);
  vi.spyOn(PromptEvent.collection, "insertOne").mockImplementation(async row =>
    ({ acknowledged: true, insertedId: row._id! }));
});
afterEach(() => { vi.restoreAllMocks(); });

it("protects every route and requires CSRF and Origin before a mutation", async () => {
  for (const call of [request(app).get(base + "/categories"), request(app).get(base + "/inventory"),
    request(app).patch(base + "/categories/service"), request(app).post(base + "/inventory/reset")]) {
    await call.expect(401);
  }
  await request(app).patch(base + "/categories/service").set(headers).unset("X-CSRF-Protection").expect(403);
  await request(app).post(base + "/inventory/reset").set(headers).set("Origin", "https://other.example").expect(403);
  expect(mongoose.connection.transaction).not.toHaveBeenCalled();
});

it("requires exact mutation fields, explicit reset and valid filters", async () => {
  await request(app).post(base + "/inventory/reset").set(headers).send(version).expect(400);
  await request(app).post(base + "/inventory/reset").set(headers).send({ ...confirmation, confirm: true }).expect(400);
  await request(app).patch(base + "/categories/service").set(headers)
    .send({ batchId: version.batchId, categoryId: "other" }).expect(400);
  await request(app).get(base + "/inventory?language=invalid").set(headers).expect(400);
  await request(app).get(base + "/inventory?clientId=other").set(headers).expect(400);
  expect(mongoose.connection.transaction).not.toHaveBeenCalled();
});

it("lists scoped category counts and excludes disabled inventory from availability", async () => {
  vi.mocked(Category.collection.find).mockReturnValue(cursor([service,
    { ...service, categoryId: "food", name: "Food", enabled: false }]));
  vi.mocked(ReviewDraft.collection.aggregate).mockReturnValue(cursor([
    { _id: "service", total: 107, used: 7 }, { _id: "food", total: 10, used: 2 },
  ]));
  const res = await request(app).get(base + "/inventory").set(headers).expect(200);
  expect(res.body).toMatchObject({ ...version, total: 117, used: 9, available: 100, state: "LOW",
    categories: [{ categoryId: "service", available: 100 }, { categoryId: "food", enabled: false,
      total: 10, used: 2, available: 0, state: "EXHAUSTED" }] });
  const categories = await request(app).get(base + "/categories").set(headers).expect(200);
  expect(categories.body.categories).toEqual(res.body.categories);
  expect(vi.mocked(Category.collection.find).mock.calls[0]![0]).toEqual(scope);
  expect(vi.mocked(ReviewDraft.collection.aggregate).mock.calls[0]![0]?.[0]).toEqual({ $match: scope });
});

it.each([[101,"NORMAL"], [100,"LOW"], [1,"LOW"], [0,"EXHAUSTED"]])(
  "returns the correct state for %i available prompts", async (free, state) => {
    vi.mocked(ReviewDraft.collection.aggregate).mockReturnValue(cursor([{ _id: "service", total: free + 2, used: 2 }]));
    const result = await inventory(id, { language: "hindi", category: "service" });
    expect(result).toMatchObject({ state, available: free, categories: [{ state }] });
    expect(vi.mocked(ReviewDraft.collection.aggregate).mock.calls[0]![0]?.[0])
      .toEqual({ $match: { ...scope, language: "hindi", category: "service" } });
  });

it("scopes category edits by tenant and batch and preserves category keys", async () => {
  const change = vi.spyOn(Category.collection, "findOneAndUpdate")
    .mockResolvedValueOnce({ ...service, name: "Support", enabled: false }).mockResolvedValue(null);
  const patch = () => request(app).patch(base + "/categories/service").set(headers)
    .send({ batchId: version.batchId, name: "Support", enabled: false });
  const res = await patch().expect(200);
  expect(res.body).toEqual({ batchId: version.batchId, categoryId: "service", name: "Support", enabled: false });
  expect(alerts.syncAlert).toHaveBeenCalledWith(clientId, session);
  expect(change.mock.calls[0]![0]).toEqual({ ...scope, categoryId: "service" });
  expect(change.mock.calls[0]![1]).toMatchObject({ $set: { name: "Support", enabled: false } });
  expect(JSON.stringify(change.mock.calls[0]![1])).not.toContain("categoryId");
  await patch().expect(404);
  expect(actions()).toEqual(["CATEGORY_DISABLED"]);
  vi.mocked(Category.collection.find).mockReturnValue(cursor([]));
  await request(app).get(base + "/inventory?category=foreign").set(headers).expect(404);
});

it.each([0, 3, 5])("uses a random five-row sample and returns %i rows without consuming", async n => {
  const rows = Array.from({ length: n }, (_, i) => ({ draftId: String(i), text: "Describe your visit", language: "english" }));
  vi.mocked(ReviewDraft.collection.aggregate).mockReturnValue(cursor(rows));
  const prompts = await selectPrompts(id, { category: "service", language: "english" });
  expect(prompts).toEqual(rows.map(row => ({ ...row, category: "service", ...version })));
  expect(vi.mocked(Category.collection.findOne).mock.calls[0]![0]).toEqual({
    ...scope, categoryId: "service", enabled: { $ne: false },
  });
  expect(vi.mocked(ReviewDraft.collection.aggregate).mock.calls[0]![0]).toEqual([
    { $match: { ...scope, category: "service", isUsed: false, language: "english" } },
    { $sample: { size: 5 } }, { $project: { _id: 0, draftId: 1, text: 1, language: 1 } },
  ]);
  expect(ReviewDraft.collection.updateOne).not.toHaveBeenCalled();
  expect(PromptEvent.collection.insertOne).not.toHaveBeenCalled();
});

it("rejects disabled usage and skips disabled, inactive and missing inventories", async () => {
  vi.mocked(Category.collection.findOne).mockResolvedValue(null);
  expect(await selectPrompts(id, { category: "service" })).toEqual([]);
  await expect(markPromptUsed(id, usage)).rejects.toMatchObject({ status: 409 });
  vi.mocked(Client.collection.findOne).mockResolvedValue({ ...client, status: "INACTIVE" });
  vi.mocked(Client.collection.findOneAndUpdate).mockResolvedValue({ ...client, status: "INACTIVE" });
  expect(await selectPrompts(id, { category: "service" })).toEqual([]);
  await expect(markPromptUsed(id, usage)).rejects.toMatchObject({ status: 409 });
  vi.mocked(Client.collection.findOne).mockResolvedValue({ ...client, activeImportBatchId: null });
  expect(await inventory(id)).toMatchObject({ total: 0, available: 0, state: "EXHAUSTED", categories: [] });
  expect(await selectPrompts(id, { category: "service" })).toEqual([]);
  expect(ReviewDraft.collection.aggregate).not.toHaveBeenCalled();
  expect(ReviewDraft.collection.updateOne).not.toHaveBeenCalled();
});

it("excludes archived clients from reads and writes", async () => {
  vi.mocked(Client.collection.findOne).mockResolvedValue(null);
  vi.mocked(Client.collection.findOneAndUpdate).mockResolvedValue(null);
  await request(app).get(base + "/inventory").set(headers).expect(404);
  await request(app).post(base + "/inventory/reset").set(headers).send(confirmation).expect(404);
  await expect(selectPrompts(id, { category: "service" })).rejects.toMatchObject({ status: 404 });
  expect(vi.mocked(Client.collection.findOneAndUpdate).mock.calls[0]![0]).toEqual({
    _id: clientId, deletedAt: null, status: { $ne: "ARCHIVED" },
  });
});

it("records one usage when concurrent attempts match one available draft", async () => {
  let used = false;
  vi.mocked(ReviewDraft.collection.updateOne).mockImplementation(async filter => {
    if (used && filter.isUsed === false) return { ...modified, modifiedCount: 0 };
    used = true;
    return modified;
  });
  const results = await Promise.allSettled([markPromptUsed(id, usage), markPromptUsed(id, usage)]);
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect(results.find(r => r.status === "rejected")).toMatchObject({ reason: { status: 409 } });
  expect(ReviewDraft.collection.updateOne).toHaveBeenCalledWith(
    { ...scope, category: "service", draftId: "A", isUsed: false },
    expect.objectContaining({ $set: expect.objectContaining({ isUsed: true }) }), expect.objectContaining({ session }));
  expect(PromptEvent.collection.insertOne).toHaveBeenCalledOnce();
  expect(alerts.syncAlert).toHaveBeenCalledExactlyOnceWith(clientId, session);
  expect(PromptEvent.collection.insertOne).toHaveBeenCalledWith(
    expect.objectContaining({ ...scope, action: "USED", epoch: 0, draftId: "A" }), expect.objectContaining({ session }));
});

it("resets one active batch, audits cleared IDs and blocks delayed operations after reset", async () => {
  vi.spyOn(ImportBatch.collection, "updateMany").mockResolvedValue(modified);
  vi.spyOn(ReviewDraft.collection, "find").mockReturnValue(cursor([{ draftId: "A" }]));
  const clear = vi.spyOn(ReviewDraft.collection, "updateMany").mockResolvedValue(modified);
  const run = () => request(app).post(base + "/inventory/reset").set(headers).send(confirmation);
  const res = await run().expect(200);
  expect(res.body).toEqual({ batchId: version.batchId, epoch: 1, resetCount: 1 });
  expect(ImportBatch.collection.updateMany).toHaveBeenCalledWith(
    { clientId, retiredUsedHashes: { $exists: true } },
    expect.objectContaining({ $unset: { retiredUsedHashes: 1 } }), expect.objectContaining({ session }));
  expect(clear).toHaveBeenCalledWith({ ...scope, isUsed: true },
    expect.objectContaining({ $set: expect.objectContaining({ isUsed: false }) }), expect.objectContaining({ session }));
  expect(PromptEvent.collection.insertOne).toHaveBeenCalledWith(
    expect.objectContaining({ ...scope, action: "RESET", epoch: 0, clearedDraftIds: ["A"] }),
    expect.objectContaining({ session }));
  vi.mocked(Client.collection.findOneAndUpdate).mockResolvedValue({ ...client, inventoryEpoch: 1 });
  await run().expect(409);
  await expect(markPromptUsed(id, usage)).rejects.toMatchObject({ status: 409 });
  expect(clear).toHaveBeenCalledOnce();
  expect(actions()).toEqual(["INVENTORY_RESET"]);
  expect(alerts.syncAlert).toHaveBeenCalledExactlyOnceWith(clientId, session);
});

it("rejects stale category edits, usage and reset after a replacement wins the client lock", async () => {
  const replacement = new Types.ObjectId();
  vi.mocked(Client.collection.findOneAndUpdate).mockResolvedValue({ ...client, activeImportBatchId: replacement });
  const clear = vi.spyOn(ReviewDraft.collection, "updateMany");
  const change = vi.spyOn(Category.collection, "findOneAndUpdate");
  await request(app).patch(base + "/categories/service").set(headers)
    .send({ batchId: version.batchId, enabled: false }).expect(409);
  await request(app).post(base + "/inventory/reset").set(headers).send(confirmation).expect(409);
  await expect(markPromptUsed(id, usage)).rejects.toMatchObject({ status: 409 });
  expect(change).not.toHaveBeenCalled();
  expect(clear).not.toHaveBeenCalled();
  expect(ReviewDraft.collection.updateOne).not.toHaveBeenCalled();
  expect(PromptEvent.collection.insertOne).not.toHaveBeenCalled();
});
