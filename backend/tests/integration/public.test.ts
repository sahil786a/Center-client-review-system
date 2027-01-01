import * as alerts from "../../src/modules/notifications/service.js";
import mongoose, { Types, type ClientSession } from "mongoose";
import request from "supertest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { Client } from "../../src/modules/clients/model.js";
import { Category, ReviewDraft } from "../../src/modules/imports/models.js";
import { PromptEvent } from "../../src/modules/inventory/event.js";

const capture = vi.hoisted(() => ({ logs: "" }));
vi.mock("../../src/config/logger.js", async () => {
  const { pino } = await import("pino");
  return { logger: pino({}, { write(line: string) { capture.logs += line; } }) };
});

const config = { NODE_ENV: "test" as const, JWT_SECRET: crypto.randomUUID(),
  CORS_ORIGIN: "https://admin.example", PUBLIC_FRONTEND_URL: "https://public.example" };
const publicId = crypto.randomUUID();
const secondId = crypto.randomUUID();
const clientId = new Types.ObjectId();
const batchId = new Types.ObjectId();
const business = { businessName: "Sample Cafe", logoUrl: null, googleReviewUrl: "https://g.page/r/sample/review" };
const client = { _id: clientId, publicId, ...business, status: "ACTIVE", ownerName: "Private Owner",
  clientId: "CL-PRIVATE", activeImportBatchId: batchId, inventoryEpoch: 0, deletedAt: null };
const other = { ...client, publicId: secondId, _id: new Types.ObjectId(), activeImportBatchId: new Types.ObjectId() };
const scope = { clientId, batchId };
const category = { _id: new Types.ObjectId(), ...scope, categoryId: "food", name: "Food", enabled: true };
const rows = Array.from({ length: 5 }, (_, i) => ({
  draftId: "INTERNAL-" + i, text: "Describe your own experience " + i, language: "english",
}));
const prefix = "/api/v1/public/clients/";
const base = prefix + publicId;
const prompts = base + "/prompts?category=food";
const cursor = (data: unknown[]) => ({ toArray: async () => data }) as never;
let app: ReturnType<typeof createApp>;
let current: typeof client;
let consumed: Set<string>;
const get = (path: string) => request(app).get(path);
type Prompt = { promptId: string; usageToken: string };
const use = (p: Prompt, target = base) => request(app).post(target + "/prompts/" + p.promptId + "/use")
  .send({ usageToken: p.usageToken });
const issue = async (): Promise<Prompt> => (await get(prompts).expect(200)).body.prompts[0];

beforeEach(() => {
  vi.spyOn(alerts, "syncAlert").mockResolvedValue(undefined);
  capture.logs = "";
  app = createApp(config);
  current = { ...client };
  consumed = new Set();
  vi.spyOn(mongoose.connection, "transaction").mockImplementation(work => work({} as ClientSession));
  vi.spyOn(Client.collection, "findOne").mockImplementation(async filter => {
    if (filter.publicId === secondId || other._id.equals(String(filter._id))) return other;
    if (current.status === "ARCHIVED" || (filter.publicId !== publicId && !clientId.equals(String(filter._id)))) return null;
    return current;
  });
  vi.spyOn(Client.collection, "findOneAndUpdate").mockImplementation(async () => current);
  vi.spyOn(Category.collection, "find").mockReturnValue(cursor([category,
    { ...category, categoryId: "hidden", enabled: false }]));
  vi.spyOn(Category.collection, "findOne").mockImplementation(async filter =>
    filter.categoryId === "food" ? category : null);
  vi.spyOn(ReviewDraft.collection, "aggregate").mockImplementation(pipeline =>
    cursor(pipeline?.[1]?.$group ? [{ _id: "food", total: 5, used: consumed.size }]
      : rows.filter(row => !consumed.has(row.draftId))));
  vi.spyOn(ReviewDraft.collection, "updateOne").mockImplementation(async filter => {
    const allowed = filter.isUsed === false && !consumed.has(filter.draftId);
    if (allowed) consumed.add(filter.draftId);
    return { acknowledged: true, matchedCount: +allowed, modifiedCount: +allowed, upsertedCount: 0, upsertedId: null };
  });
  vi.spyOn(PromptEvent.collection, "insertOne").mockImplementation(async doc =>
    ({ acknowledged: true, insertedId: doc._id! }));
});

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it("resolves exclusively by public UUID and returns a no-store public profile", async () => {
  const r = await get(base).set("Origin", config.PUBLIC_FRONTEND_URL).expect(200)
    .expect("Access-Control-Allow-Origin", config.PUBLIC_FRONTEND_URL).expect("Cache-Control", /no-store/);
  expect(r.body).toEqual({ ...business, availability: "AVAILABLE" });
  expect(vi.mocked(Client.collection.findOne).mock.calls[0]![0]).toEqual({
    publicId, deletedAt: null, status: { $ne: "ARCHIVED" },
  });
  await get(prefix + clientId).expect(400);
  await get(prefix + client.clientId).expect(400);
  await get(prefix + crypto.randomUUID()).expect(404);
});

it("restores access at the same QR identifier after reactivation and hides archived clients", async () => {
  const p = await issue();
  current.status = "INACTIVE";
  for (const path of [base, base + "/categories", prompts]) {
    const res = await get(path).expect(503).expect("Cache-Control", /no-store/);
    expect(res.body.error.code).toBe("CLIENT_UNAVAILABLE");
    expect(res.text).not.toContain(business.businessName);
  }
  await use(p).expect(503);
  current.status = "ACTIVE";
  current.businessName = "Renamed Cafe";
  expect((await get(base).expect(200)).body.businessName).toBe("Renamed Cafe");
  current.status = "ARCHIVED";
  for (const path of [base, base + "/categories", prompts]) await get(path).expect(404);
  await use(p).expect(404);
  expect(ReviewDraft.collection.updateOne).not.toHaveBeenCalled();
});

it("lists only enabled categories without counts or batch identifiers", async () => {
  const r = await get(base + "/categories?language=english").expect(200);
  expect(r.body).toEqual({ categories: [{ categoryId: "food", name: "Food", available: true }] });
  expect(vi.mocked(ReviewDraft.collection.aggregate).mock.calls[0]![0]?.[0])
    .toEqual({ $match: { ...scope, language: "english" } });
  for (const key of ["hidden", "unknown"]) {
    expect((await get(base + "/prompts?category=" + key).expect(200)).body.prompts).toEqual([]);
  }
});

it("issues five opaque selections without consuming or exposing private data", async () => {
  const r = await get(prompts + "&language=english").expect(200).expect("Cache-Control", /no-store/);
  expect(r.body.prompts).toHaveLength(5);
  expect(new Set(r.body.prompts.map((p: Prompt) => p.promptId)).size).toBe(5);
  expect(r.body.prompts[0]).toEqual({ promptId: expect.any(String), usageToken: expect.any(String),
    text: rows[0]!.text, language: "english" });
  expect(vi.mocked(ReviewDraft.collection.aggregate).mock.calls[0]![0]?.[0]).toEqual({
    $match: { ...scope, category: "food", language: "english", isUsed: false },
  });
  expect(ReviewDraft.collection.updateOne).not.toHaveBeenCalled();
  for (const value of [String(clientId), String(batchId), client.ownerName, client.clientId,
    config.JWT_SECRET, "INTERNAL-", "draftId", "inventoryEpoch"]) expect(r.text).not.toContain(value);
  await use(r.body.prompts[0]).expect(204);
  expect(capture.logs).not.toContain(r.body.prompts[0].usageToken);
});

it("keeps direct review access with no import, a partial sample or exhausted inventory", async () => {
  vi.mocked(Client.collection.findOne).mockResolvedValue({ ...client, activeImportBatchId: null });
  expect((await get(base).expect(200)).body).toEqual({ ...business, availability: "DIRECT_ONLY" });
  expect((await get(base + "/categories").expect(200)).body.categories).toEqual([]);
  expect((await get(prompts).expect(200)).body).toEqual({ prompts: [], googleReviewUrl: business.googleReviewUrl });
  vi.mocked(Client.collection.findOne).mockResolvedValue(current);
  rows.slice(1).forEach(row => consumed.add(row.draftId));
  const last = await get(prompts).expect(200);
  expect(last.body.prompts).toHaveLength(1);
  await use(last.body.prompts[0]).expect(204);
  expect((await get(prompts).expect(200)).body.prompts).toEqual([]);
  expect((await get(base).expect(200)).body).toEqual({ ...business, availability: "DIRECT_ONLY" });
});

it("rejects malformed selectors and extra fields without consuming inventory", async () => {
  for (const query of ["", "?category=", "?category=a&category=b", "?category[$ne]=x",
    "?category=food&language=unknown", "?category=food&limit=99"]) await get(base + "/prompts" + query).expect(400);
  await get(base + "/categories?language=unknown").expect(400);
  const p = await issue();
  await use({ ...p, promptId: "INTERNAL-0" }).expect(400);
  const path = base + "/prompts/" + p.promptId + "/use";
  await request(app).post(path).send({}).expect(400);
  await request(app).post(path).send({ usageToken: p.usageToken, draftId: "INTERNAL-1" }).expect(400);
  expect(Client.collection.findOneAndUpdate).not.toHaveBeenCalled();
});

it("rejects expired, tampered, substituted and cross-tenant authorization", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const p = await issue();
  await use(p, prefix + secondId).expect(403);
  await use({ ...p, promptId: crypto.randomUUID() }).expect(403);
  await use({ ...p, usageToken: "invalid" }).expect(403);
  const bytes = Buffer.from(p.usageToken, "base64url");
  bytes[15] = bytes[15]! ^ 1;
  await use({ ...p, usageToken: bytes.toString("base64url") }).expect(403);
  vi.setSystemTime(Date.now() + 300_000);
  await use(p).expect(403);
  expect(Client.collection.findOneAndUpdate).not.toHaveBeenCalled();
});

it("allows one atomic use across concurrent submissions, replays and overlapping selections", async () => {
  const first = await issue();
  const second = await issue();
  const results = await Promise.all([use(first), use(first), use(second)]);
  expect(results.map(r => r.status).sort()).toEqual([204, 409, 409]);
  await use(first).expect(409);
  expect(PromptEvent.collection.insertOne).toHaveBeenCalledOnce();
  expect(alerts.syncAlert).toHaveBeenCalledOnce();
  expect(ReviewDraft.collection.updateOne).toHaveBeenCalledWith(
    { ...scope, category: "food", draftId: rows[0]!.draftId, isUsed: false },
    expect.objectContaining({ $set: expect.objectContaining({ isUsed: true }) }), expect.anything());
});

it("rejects a replaced batch, reset epoch and disabled category", async () => {
  const p = await issue();
  current.activeImportBatchId = new Types.ObjectId();
  await use(p).expect(409);
  current.activeImportBatchId = batchId;
  current.inventoryEpoch++;
  await use(p).expect(409);
  current.inventoryEpoch = 0;
  vi.mocked(Category.collection.findOne).mockResolvedValue(null);
  await use(p).expect(409);
  expect(ReviewDraft.collection.updateOne).not.toHaveBeenCalled();
});

it("limits selection and usage separately and leaves direct access open under the general limit", async () => {
  for (let i = 0; i < 10; i++) await get(prompts).expect(200);
  await get(prompts).expect(429).expect("Cache-Control", /no-store/);
  const invalid = { promptId: crypto.randomUUID(), usageToken: "invalid" };
  for (let i = 0; i < 15; i++) await use(invalid).expect(403);
  await use(invalid).expect(429);
  await get(base).expect(200);
});

it("limits invalid UUID probes before database access and rejects broken URL encoding", async () => {
  await get(prefix + "%E0%A4").expect(400);
  for (let i = 0; i < 59; i++) await get(prefix + "invalid").expect(400);
  const response = await get(base).expect(429);
  expect(response.body.error.code).toBe("RATE_LIMITED");
  expect(Client.collection.findOne).not.toHaveBeenCalled();
});

it("pages only available active-batch prompts and issues at most five tokens", async () => {
  const aggregate = vi.mocked(ReviewDraft.collection.aggregate);
  aggregate.mockReturnValueOnce(cursor([...rows, { ...rows[0], draftId: "extra" }]));
  const page = await get(prompts + "&language=english&page=2").expect(200);
  expect(page.body.hasMore).toBe(true);
  expect(page.body.prompts).toHaveLength(5);
  expect(aggregate.mock.calls[0]![0]?.slice(0, 4)).toEqual([
    { $match: { ...scope, category: "food", language: "english", isUsed: false } },
    { $sort: { draftId: 1 } }, { $skip: 5 }, { $limit: 6 },
  ]);
  expect((await get(prompts + "&page=3").expect(200)).body.hasMore).toBe(false);
  expect(ReviewDraft.collection.updateOne).not.toHaveBeenCalled();
  await use(page.body.prompts[0]).expect(204);
  for (const invalid of ["0", "2001", "1.5", "1&page=2"]) await get(prompts + "&page=" + invalid).expect(400);
});
