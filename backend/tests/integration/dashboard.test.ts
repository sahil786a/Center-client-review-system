import { Enquiry } from "../../src/modules/enquiries/model.js";
import jwt from "jsonwebtoken";
import mongoose, { type ClientSession, Types } from "mongoose";
import request from "supertest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { Activity } from "../../src/modules/activity/model.js";
import { Admin, Session } from "../../src/modules/auth/models.js";
import { Client } from "../../src/modules/clients/model.js";
import { Notification } from "../../src/modules/notifications/model.js";

vi.mock("../../src/config/logger.js", async () => {
  const { pino } = await import("pino");
  return { logger: pino({ enabled: false }) };
});

const secret = crypto.randomUUID();
const app = createApp({ NODE_ENV: "test", JWT_SECRET: secret, CORS_ORIGIN: "https://admin.example",
  PUBLIC_FRONTEND_URL: "https://public.example" });
const base = "/api/v1/admin/dashboard";
const cursor = (rows: unknown[]) => ({ toArray: async () => rows }) as never;
const id = () => new Types.ObjectId();
const client = (clientId: string, total: number, used = 0) => ({
  _id: id(), clientId, businessName: "Sample", status: "ACTIVE", ownerName: "private",
  activeImportBatchId: id(), categories: [{ categoryId: "food", enabled: true }],
  counts: [{ _id: "food", total, used }],
});
let cookie: string;
const get = (path: string) => request(app).get(base + path).set("Cookie", cookie);

beforeEach(() => {
  cookie = "access=" + jwt.sign({ sid: crypto.randomUUID(), sub: "super-admin" }, secret,
    { audience: "access", issuer: "ccrs", expiresIn: 60 });
  vi.spyOn(Session.collection, "findOne").mockResolvedValue({ _id: "session" });
  vi.spyOn(Admin.collection, "findOne").mockResolvedValue({ _id: "super-admin", role: "SUPER_ADMIN" });
  vi.spyOn(mongoose.connection, "transaction").mockImplementation(work => work({} as ClientSession));
  vi.spyOn(Enquiry.collection, "aggregate").mockReturnValue(cursor([]));
  vi.spyOn(Client.collection, "aggregate").mockReturnValue(cursor([]));
  vi.spyOn(Client.collection, "countDocuments").mockResolvedValue(0);
  vi.spyOn(Notification.collection, "aggregate").mockReturnValue(cursor([]));
  vi.spyOn(Notification.collection, "find").mockReturnValue(cursor([]));
  vi.spyOn(Activity.collection, "find").mockReturnValue(cursor([]));
  vi.spyOn(Activity.collection, "countDocuments").mockResolvedValue(0);
});
afterEach(() => { vi.restoreAllMocks(); });

it("protects all dashboard reads", async () => {
  for (const path of ["/summary", "/activity", "/inventory-alerts"]) {
    await request(app).get(base + path).expect(401);
  }
  expect(Client.collection.aggregate).not.toHaveBeenCalled();
  expect(Activity.collection.find).not.toHaveBeenCalled();
});

it("rejects invalid, duplicate and unknown query keys before dashboard queries", async () => {
  for (const path of ["/summary?page=1", "/activity?action=OTHER", "/activity?limit=101",
    "/activity?page=1&page=2", "/inventory-alerts?page=0", "/inventory-alerts?action=CLIENT_CREATED"]) {
    await get(path).expect(400);
  }
  expect(Client.collection.aggregate).not.toHaveBeenCalled();
  expect(Activity.collection.find).not.toHaveBeenCalled();
});

it("returns zeros and empty pages without a notification lookup", async () => {
  const res = await get("/summary").expect("Cache-Control", /no-store/).expect(200);
  expect(res.body).toEqual({
    clients: { total: 0, active: 0, inactive: 0, archived: 0 },
    inventory: { total: 0, used: 0, available: 0, unavailable: 0 },
    inventoryClients: { normal: 0, low: 0, exhausted: 0, notImported: 0 },
    enquiries: { total: 0, new: 0, contacted: 0, closed: 0 },
    notifications: { unread: 0, critical: 0 },
  });
  const pagination = { page: 1, limit: 20, total: 0, pages: 0 };
  expect((await get("/activity").expect(200)).body).toEqual({ activities: [], pagination });
  expect(vi.mocked(Activity.collection.countDocuments).mock.calls[0]![1]).toMatchObject({ hint: { _id: 1 } });
  expect((await get("/inventory-alerts").expect(200)).body).toEqual({ alerts: [], pagination });
  expect(Notification.collection.find).not.toHaveBeenCalled();
});

it("counts current inventory, disabled categories and active notifications with separate archives", async () => {
  vi.mocked(Enquiry.collection.aggregate).mockReturnValue(cursor([
    { _id: "NEW", count: 2 }, { _id: "CONTACTED", count: 1 }, { _id: "CLOSED", count: 3 },
  ]));
  const disabled = client("disabled", 8, 3);
  disabled.categories[0]!.enabled = false;
  vi.mocked(Client.collection.aggregate).mockReturnValue(cursor([
    client("normal", 102, 1), client("low", 100), client("last", 2, 1), client("empty", 1, 1), disabled,
    { ...client("missing", 0), activeImportBatchId: null },
    { ...client("offline", 10, 2), status: "INACTIVE" },
  ]));
  vi.mocked(Client.collection.countDocuments).mockResolvedValue(4);
  vi.mocked(Notification.collection.aggregate).mockReturnValue(cursor([{ unread: 3, critical: 2, total: 4 }]));
  expect((await get("/summary").expect(200)).body).toEqual({
    clients: { total: 7, active: 6, inactive: 1, archived: 4 },
    inventory: { total: 223, used: 8, available: 202, unavailable: 13 },
    inventoryClients: { normal: 1, low: 2, exhausted: 2, notImported: 1 },
    enquiries: { total: 6, new: 2, contacted: 1, closed: 3 },
    notifications: { unread: 3, critical: 2 },
  });
  expect(vi.mocked(Client.collection.countDocuments).mock.calls[0]![0]).toEqual({ status: "ARCHIVED" });
  expect(vi.mocked(Notification.collection.aggregate).mock.calls[0]![0]?.[0]).toEqual({ $match: { status: "ACTIVE" } });
});

it("restricts both joins to the tenant and active batch and groups drafts inside MongoDB", async () => {
  await get("/summary").expect(200);
  const pipeline = vi.mocked(Client.collection.aggregate).mock.calls[0]![0]!;
  expect(pipeline[0]).toEqual({ $match: { deletedAt: null, status: { $in: ["ACTIVE", "INACTIVE"] } } });
  for (const [i, from] of ["categories", "review_drafts"].entries()) {
    const join = pipeline[i + 2]!.$lookup;
    expect(join).toMatchObject({ from, localField: "_id", foreignField: "clientId",
      let: { batch: { $ifNull: ["$activeImportBatchId", false] } } });
    expect(join.pipeline[0]).toEqual({ $match: { $expr: { $eq: ["$batchId", "$$batch"] } } });
  }
  expect(pipeline[3]!.$lookup.pipeline[1]).toEqual({ $group: {
    _id: "$category", total: { $sum: 1 }, used: { $sum: { $cond: ["$isUsed", 1, 0] } },
  } });
});

it("pages active attention states, links matching notifications and never invents one", async () => {
  const empty = client("empty", 1, 1), low = client("low", 100);
  const rows = [low, client("full", 101), { ...client("missing", 0), activeImportBatchId: null }, empty];
  vi.mocked(Client.collection.aggregate).mockReturnValue(cursor(rows));
  const alert = { _id: id(), clientId: empty._id, type: "INVENTORY_EXHAUSTED" };
  vi.mocked(Notification.collection.find).mockReturnValue(cursor([alert]));
  const res = await get("/inventory-alerts?limit=2").expect(200);
  expect(res.body.pagination).toEqual({ page: 1, limit: 2, total: 3, pages: 2 });
  expect(res.body.alerts).toMatchObject([
    { clientId: "empty", inventoryState: "EXHAUSTED", severity: "CRITICAL", notificationId: String(alert._id) },
    { clientId: "low", available: 100, severity: "WARNING", notificationId: null },
  ]);
  expect(res.text).not.toContain("private");
  expect(vi.mocked(Client.collection.aggregate).mock.calls[0]![0]?.[0])
    .toEqual({ $match: { deletedAt: null, status: "ACTIVE" } });
  expect(vi.mocked(Notification.collection.find).mock.calls[0]![0])
    .toEqual({ status: "ACTIVE", clientId: { $in: [empty._id, low._id] } });
  const next = await get("/inventory-alerts?page=2&limit=2").expect(200);
  expect(next.body.alerts).toMatchObject([{ inventoryState: "NOT_IMPORTED", severity: null, notificationId: null }]);
});

it("paginates newest activity across archives with only safe fields and one client query", async () => {
  const row = { ...client("archived", 0), status: "ARCHIVED" };
  const log = { _id: id(), clientId: row._id, action: "PROFILE_UPDATED", createdAt: new Date(),
    metadata: { fields: ["businessName"], batchId: id() }, actorId: "private", requestId: "private" };
  vi.mocked(Activity.collection.find).mockReturnValue(cursor([log]));
  vi.mocked(Activity.collection.countDocuments).mockResolvedValue(3);
  const lookup = vi.spyOn(Client.collection, "find").mockReturnValue(cursor([row]));
  const res = await get("/activity?action=PROFILE_UPDATED&page=2&limit=1").expect(200);
  expect(res.body).toEqual({ activities: [{ id: String(log._id), action: log.action,
    createdAt: log.createdAt.toISOString(), metadata: { fields: ["businessName"] },
    client: { id: String(row._id), clientId: row.clientId, businessName: row.businessName, status: "ARCHIVED" } }],
    pagination: { page: 2, limit: 1, total: 3, pages: 3 } });
  const [filter, options] = vi.mocked(Activity.collection.find).mock.calls[0]!;
  expect(filter).toEqual({ action: log.action });
  expect(options).toMatchObject({ skip: 1, limit: 1, sort: { createdAt: -1, _id: -1 } });
  expect(vi.mocked(Activity.collection.countDocuments).mock.calls[0]![0]).toEqual(filter);
  expect(lookup).toHaveBeenCalledOnce();
});

it("counts blocked unused prompts once when client and category are both disabled", async () => {
  const offline = { ...client("offline", 10, 4), status: "INACTIVE" };
  offline.categories[0]!.enabled = false;
  vi.mocked(Client.collection.aggregate).mockReturnValue(cursor([offline]));
  const { inventory } = (await get("/summary").expect(200)).body;
  expect(inventory).toEqual({ total: 10, used: 4, available: 0, unavailable: 6 });
});

it("reports only unused disabled inventory as unavailable in a mixed alert", async () => {
  const mixed = client("mixed", 8, 3);
  mixed.categories.push({ categoryId: "service", enabled: false });
  mixed.counts.push({ _id: "service", total: 12, used: 2 });
  vi.mocked(Client.collection.aggregate).mockReturnValue(cursor([mixed]));
  const { alerts } = (await get("/inventory-alerts").expect(200)).body;
  expect(alerts[0]).toMatchObject({ total: 20, used: 5, available: 5, unavailable: 10 });
});
