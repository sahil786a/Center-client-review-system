import { mockActivity, actions } from "../activity-fixture.js";
import * as alerts from "../../src/modules/notifications/service.js";
import mongoose, { Types, type ClientSession } from "mongoose";
import request from "supertest";
import { afterEach, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { Category, ImportBatch, ReviewDraft } from "../../src/modules/imports/models.js";
import { Admin, Session } from "../../src/modules/auth/models.js";
import jwt from "jsonwebtoken";
import { Client } from "../../src/modules/clients/model.js";

vi.mock("../../src/config/logger.js", async () => {
  const { pino } = await import("pino");
  return { logger: pino({ enabled: false }) };
});

const config = { NODE_ENV: "test" as const, JWT_SECRET: crypto.randomUUID(),
  CORS_ORIGIN: "https://admin.example", PUBLIC_FRONTEND_URL: "https://public.example" };
const app = createApp(config);
const id = new Types.ObjectId();
const base = "/api/v1/admin/clients/" + id + "/imports/";
afterEach(() => { vi.restoreAllMocks(); });

function authenticated(action = "preview") {
  const token = jwt.sign({ sid: crypto.randomUUID(), sub: "super-admin" }, config.JWT_SECRET,
    { audience: "access", issuer: "ccrs", expiresIn: 60 });
  vi.spyOn(Session.collection, "findOne").mockResolvedValue({ _id: "session" });
  vi.spyOn(Admin.collection, "findOne").mockResolvedValue({ _id: "super-admin", role: "SUPER_ADMIN" });
  return request(app).post(base + action).set("Cookie", "access=" + token)
    .set("Origin", config.CORS_ORIGIN).set("X-CSRF-Protection", "1");
}

it("blocks unauthorized and cross-origin requests before client lookup", async () => {
  const lookup = vi.spyOn(Client.collection, "findOne");
  await request(app).post(base + "preview").expect(401);
  await authenticated().unset("X-CSRF-Protection").expect(403);
  await authenticated().set("Origin", "https://other.example").expect(403);
  expect(lookup).not.toHaveBeenCalled();
});

it("excludes archived clients before reading a file", async () => {
  const lookup = vi.spyOn(Client.collection, "findOne").mockResolvedValue(null);
  await authenticated().expect(404);
  expect(lookup.mock.calls[0]![0]).toEqual({ _id: id, deletedAt: null, status: { $ne: "ARCHIVED" } });
});

it("limits uploads and rejects malformed JSON", async () => {
  vi.spyOn(Client.collection, "findOne").mockResolvedValue({ _id: id });
  await authenticated().attach("file", Buffer.alloc(10 * 1024 * 1024 + 1), "input.json").expect(413);
  await authenticated().attach("file", Buffer.from("{"), "input.json").expect(400);
  await authenticated().attach("file", Buffer.from("{}"), "input.exe").expect(400);
});

const sample = {
  categories: ["food_experience", "interior_ambience"],
  totalDrafts: 2,
  drafts: [
    { draftId: "HS0001", language: "english", category: "food_experience",
      text: "Describe your actual experience with the food.", keywords: ["food", "taste"], isUsed: false },
    { draftId: "HS0002", language: "hinglish", category: "interior_ambience",
      text: "Seating aur atmosphere ka apna experience batayein.", keywords: ["seating", "ambience"], isUsed: false },
  ],
};
const file = Buffer.from(JSON.stringify(sample));
const preview = (data = file) => authenticated().attach("file", data, "input.json");
const replace = (digest: string, data = file) => authenticated("replace")
  .set("X-Import-Confirmation", "REPLACE").set("X-Preview-Digest", digest).attach("file", data, "input.json");

it("previews valid and duplicate records without writing any inventory or history", async () => {
  vi.spyOn(Client.collection, "findOne").mockResolvedValue({ _id: id });
  const writes = [vi.spyOn(Client.collection, "updateOne"), vi.spyOn(ImportBatch.collection, "insertOne"),
    vi.spyOn(ReviewDraft.collection, "insertMany"), vi.spyOn(Category.collection, "insertMany")];
  const res = await preview().expect(200);
  expect(res.body).toMatchObject({ valid: true, validRecords: 2, totalDrafts: 2, duplicates: 0,
    previewDigest: expect.stringMatching(/^[a-f0-9]{64}$/),
    categoryCounts: sample.categories.map(categoryId => ({ categoryId, count: 1 })) });
  const invalid = await preview(Buffer.from(JSON.stringify({ ...sample,
    drafts: [sample.drafts[0], sample.drafts[0]] }))).expect(200);
  expect(invalid.body).toMatchObject({ valid: false, duplicates: 1, validRecords: 1, previewDigest: null,
    errors: [{ code: "DUPLICATE_ID" }, { code: "DUPLICATE_CONTENT" }] });
  for (const write of writes) expect(write).not.toHaveBeenCalled();
});

it("accepts exactly 10 MiB and rejects unsafe keys", async () => {
  vi.spyOn(Client.collection, "findOne").mockResolvedValue({ _id: id });
  const padded = Buffer.alloc(10 * 1024 * 1024, 32);
  file.copy(padded);
  expect((await preview(padded).expect(200)).body.valid).toBe(true);
  await preview(Buffer.from('{"drafts":[{"$set":1}]}')).expect(400);
});

it("protects replacement against missing confirmation, file changes, stale and cross-tenant previews", async () => {
  const lookup = vi.spyOn(Client.collection, "findOne").mockResolvedValue({ _id: id });
  const insert = vi.spyOn(ImportBatch.collection, "insertOne");
  const { previewDigest } = (await preview().expect(200)).body;
  await request(app).post(base + "replace").expect(401);
  await authenticated("replace").unset("X-CSRF-Protection").expect(403);
  await authenticated("replace").attach("file", file, "input.json").expect(400);
  await replace(previewDigest, Buffer.concat([file, Buffer.from(" ")])).expect(409);
  lookup.mockResolvedValue({ _id: id, activeImportBatchId: new Types.ObjectId() });
  await replace(previewDigest).expect(409);
  lookup.mockResolvedValue({ _id: new Types.ObjectId() });
  await replace(previewDigest).expect(409);
  lookup.mockResolvedValue(null);
  await replace(previewDigest).expect(404);
  expect(insert).not.toHaveBeenCalled();
});

it("commits exact draft fields under server-assigned tenant and batch references", async () => {
  vi.spyOn(alerts, "syncAlert").mockResolvedValue(undefined);
  mockActivity();
  const previous = new Types.ObjectId();
  vi.spyOn(Client.collection, "findOne").mockResolvedValue({ _id: id, activeImportBatchId: previous });
  const session = {} as ClientSession;
  vi.spyOn(mongoose.connection, "transaction").mockImplementation(work => work(session));
  const updated = { acknowledged: true, matchedCount: 1, modifiedCount: 1, upsertedCount: 0, upsertedId: null };
  vi.spyOn(Client.collection, "updateOne").mockResolvedValue(updated);
  vi.spyOn(ImportBatch.collection, "insertOne").mockImplementation(async doc =>
    ({ acknowledged: true, insertedId: doc._id! }));
  vi.spyOn(ImportBatch.collection, "updateOne").mockResolvedValue(updated);
  vi.spyOn(ReviewDraft.collection, "distinct").mockResolvedValue([]);
  vi.spyOn(ImportBatch.collection, "aggregate").mockReturnValue({ toArray: async () => [] } as never);
  for (const model of [Category, ReviewDraft]) {
    vi.spyOn(model.collection, "insertMany").mockResolvedValue({
      acknowledged: true, insertedCount: 2, insertedIds: { 0: new Types.ObjectId(), 1: new Types.ObjectId() },
    });
    vi.spyOn(model.collection, "deleteMany").mockResolvedValue({ acknowledged: true, deletedCount: 2 });
  }
  const { previewDigest, categoryCounts } = (await preview().expect(200)).body;
  const res = await replace(previewDigest).expect(200);
  expect(res.body).toMatchObject({ outcome: "SUCCEEDED", recordCount: 2, categoryCounts });
  const batchId = new Types.ObjectId(res.body.batchId);
  expect(ReviewDraft.collection.insertMany).toHaveBeenCalledWith(sample.drafts.map(row =>
    expect.objectContaining({ ...row, clientId: id, batchId, contentHash: expect.any(String) })),
    expect.objectContaining({ session }));
  expect(ReviewDraft.collection.deleteMany).toHaveBeenCalledWith(
    { clientId: id, batchId: previous }, expect.objectContaining({ session }));
  vi.mocked(ReviewDraft.collection.insertMany).mockRejectedValueOnce(new Error("private failure"));
  const failed = await replace(previewDigest).expect(500);
  expect(failed.text).not.toContain("private failure");
  expect(actions()).toEqual(["INVENTORY_REPLACED"]);
  expect(ImportBatch.collection.updateOne).toHaveBeenLastCalledWith(
    expect.objectContaining({ clientId: id, outcome: "PENDING" }),
    expect.objectContaining({ $set: expect.objectContaining({ outcome: "FAILED" }) }),
    expect.not.objectContaining({ session }));
});
