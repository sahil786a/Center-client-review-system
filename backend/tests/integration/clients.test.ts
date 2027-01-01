import { ClientDeletion } from "../../src/modules/clients/lifecycle.js";
import { Category, ReviewDraft } from "../../src/modules/imports/models.js";
import { PromptEvent } from "../../src/modules/inventory/event.js";
import { Notification } from "../../src/modules/notifications/model.js";
import { Activity } from "../../src/modules/activity/model.js";
import { ImportBatch } from "../../src/modules/imports/models.js";
import { mockActivity, actions } from "../activity-fixture.js";
import mongoose, { type ClientSession } from "mongoose";
import * as alerts from "../../src/modules/notifications/service.js";
import { crc32 } from "node:zlib";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import QRCode from "qrcode";
import { localLogos } from "../../src/providers/storage/logos.js";
import { appSchema } from "../../src/config/env.js";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { Admin, Session } from "../../src/modules/auth/models.js";
import { tokens } from "../../src/modules/auth/tokens.js";
import { Client } from "../../src/modules/clients/model.js";

vi.mock("../../src/config/logger.js", async () => {
  const { pino } = await import("pino");
  return { logger: pino({ enabled: false }) };
});

const config = { CORS_ORIGIN: "https://admin.example.test", NODE_ENV: "test" as const,
  PUBLIC_FRONTEND_URL: "https://public.example", JWT_SECRET: crypto.randomUUID() };
let app = createApp(config);
const base = "/api/v1/admin/clients";
const input = { ownerName: "  Alex  Smith ", businessName: "Test Shop",
  googleReviewUrl: "https://g.page/r/Example_ID/review" };
const headers = { Origin: config.CORS_ORIGIN, "X-CSRF-Protection": "1" };
const row = new Client({ ...input, slug: "test-shop", clientId: "CL-1", publicId: crypto.randomUUID() }).toObject();
const path = base + "/" + row._id;
const collection = Client.collection;
let cookie: string;
const lifecycleSession = {} as ClientSession;

beforeEach(() => {
  mockActivity();
  vi.spyOn(alerts, "syncAlert").mockResolvedValue(undefined);
  vi.spyOn(mongoose.connection, "transaction").mockImplementation(work => work(lifecycleSession));
  const pair = tokens(config).issue(crypto.randomUUID(), Math.floor(Date.now() / 1000) + 600);
  pair.send({
    cookie(name: string, value: string) { if (name === "access") cookie = "access=" + value; },
    status() { return { end() {} }; },
  } as unknown as import("express").Response);
  vi.spyOn(Session.collection, "findOne").mockResolvedValue({ _id: "session" });
  vi.spyOn(Admin.collection, "findOne").mockResolvedValue({ _id: "super-admin", role: "SUPER_ADMIN" });
});
afterEach(() => { vi.restoreAllMocks(); });

const get = (url: string) => request(app).get(url).set("Cookie", cookie);
const post = () => request(app).post(base).set("Cookie", cookie).set(headers);
const patch = (url: string) => request(app).patch(url).set("Cookie", cookie).set(headers);
const remove = () => request(app).delete(path).set("Cookie", cookie).set(headers);

it("requires authentication for every endpoint and checks admin role", async () => {
  for (const call of [request(app).get(base), request(app).get(path), request(app).post(base),
    request(app).patch(path), request(app).patch(path + "/status"), request(app).delete(path),
    request(app).post(path + "/restore"), request(app).delete(path + "/permanent")]) {
    await call.expect(401);
  }
  vi.mocked(Admin.collection.findOne).mockResolvedValue({ _id: "super-admin", role: "other" });
  await get(base).expect(403);
});

it("requires CSRF and allowed origin for mutations", async () => {
  for (const call of [post(), patch(path), patch(path + "/status"), remove(), restore(), permanent()]) {
    await call.unset("X-CSRF-Protection").expect(403);
  }
  await post().set("Origin", "https://other.example").expect(403);
});

it("creates a sanitized client and retries collisions with new identifiers", async () => {
  const insert = vi.spyOn(collection, "insertOne")
    .mockRejectedValueOnce(Object.assign(new Error("duplicate"), { code: 11000 }))
    .mockResolvedValue({ acknowledged: true, insertedId: row._id });
  const res = await post().send(input).expect(201);
  expect(actions()).toEqual(["CLIENT_CREATED"]);
  const client = res.body.client;
  expect(client).toMatchObject({ ownerName: "Alex Smith", businessName: "Test Shop",
    slug: "test-shop", status: "ACTIVE", logoUrl: null, deletedAt: null,
    clientId: expect.stringMatching(/^CL-[A-F0-9]{16}$/), publicId: expect.any(String) });
  expect(client._id).toBeUndefined();
  expect(client.__v).toBeUndefined();
  const first = insert.mock.calls[0]![0];
  expect(client.clientId).not.toBe(first.clientId);
  expect(client.publicId).not.toBe(first.publicId);
  for (const key of ["clientId", "publicId"]) {
    expect(Client.schema.path(key).options.immutable).toBe(true);
    expect(Client.schema.path(key).options.unique).toBe(true);
  }
});

it("bounds duplicate retries and returns a safe conflict", async () => {
  const insert = vi.spyOn(collection, "insertOne")
    .mockRejectedValue(Object.assign(new Error("private"), { code: 11000 }));
  const res = await post().send(input).expect(409);
  expect(insert).toHaveBeenCalledTimes(3);
  expect(res.text).not.toContain("private");
});

it("rejects invalid review links, malformed input and mass assignment", async () => {
  for (const googleReviewUrl of ["http://g.page/r/x/review", "https://g.page.evil.test/r/x/review",
    "https://g.page@evil.test/r/x/review", "https://search.google.com.evil.test/local/writereview",
    "https://www.google.com/url?q=evil"]) {
    await post().send({ ...input, googleReviewUrl }).expect(400);
  }
  await post().send({ ...input, ownerName: " " }).expect(400);
  await get(base + "/bad-id").expect(400);
  await patch(path).send({}).expect(400);
  for (const key of ["_id", "clientId", "publicId", "slug", "status", "deletedAt", "logoUrl", "$set"]) {
    await post().send({ ...input, [key]: "x" }).expect(400);
    await patch(path).send({ ownerName: "Changed", [key]: "x" }).expect(400);
  }
  await patch(path + "/status").send({ status: "ARCHIVED" }).expect(400);
  await get(base + "?page=0").expect(400);
  await get(base + "?limit=101").expect(400);
});

it("paginates stable results with literal search and status filters", async () => {
  const find = vi.spyOn(collection, "find").mockReturnValue({ toArray: async () => [row] } as never);
  const count = vi.spyOn(collection, "countDocuments").mockResolvedValue(4);
  const res = await get(base).query({ search: "A.*", page: 2, limit: 2, status: "ACTIVE" }).expect(200);
  expect(res.body.pagination).toEqual({ page: 2, limit: 2, total: 4, pages: 2 });
  const [filter, options] = find.mock.calls[0]!;
  expect(options).toMatchObject({ skip: 2, limit: 2, sort: { createdAt: -1, _id: -1 } });
  expect(filter).toEqual({ status: "ACTIVE", $or: [
    { ownerName: /A\.\*/i }, { businessName: /A\.\*/i }, { clientId: /A\.\*/i },
  ] });
  expect(count.mock.calls[0]![0]).toEqual(filter);
  await get(base).expect(200);
  expect(find.mock.calls[1]![0]).toEqual({ deletedAt: null });
  await get(base + "?status=ARCHIVED").expect(200);
  expect(find.mock.calls[2]![0]).toEqual({ status: "ARCHIVED" });
});

it("scopes details and updates to one client and preserves both IDs", async () => {
  const read = vi.spyOn(collection, "findOne").mockResolvedValue(row);
  const res = await get(path).expect(200);
  expect(read.mock.calls[0]![0]).toEqual({ _id: row._id, deletedAt: null });
  const edit = vi.spyOn(collection, "findOneAndUpdate").mockResolvedValue({ ...row, businessName: "New Store" });
  const changed = await patch(path).send({ businessName: "New Store",
    googleReviewUrl: "https://search.google.com/local/writereview?placeid=ChIJ_123" }).expect(200);
  expect(changed.body.client).toMatchObject({ clientId: res.body.client.clientId, publicId: row.publicId });
  const [filter, update] = edit.mock.calls[0]!;
  expect(filter).toMatchObject({ _id: row._id, deletedAt: null });
  expect(update).toMatchObject({ $set: { businessName: "New Store", slug: "new-store" } });
  expect(JSON.stringify(update)).not.toMatch(/clientId|publicId/);
});

it("activates, deactivates and soft deletes with an atomic archive guard", async () => {
  const edit = vi.spyOn(collection, "findOneAndUpdate").mockResolvedValue(row);
  for (const status of ["INACTIVE", "ACTIVE"]) {
    await patch(path + "/status").send({ status }).expect(200);
    expect(edit.mock.lastCall![1]).toMatchObject({ $set: { status } });
  }
  await remove().expect(204);
  expect(alerts.syncAlert).toHaveBeenCalledTimes(3);
  expect(actions()).toEqual(["CLIENT_DEACTIVATED", "CLIENT_ACTIVATED", "CLIENT_ARCHIVED"]);
  expect(edit.mock.lastCall![1]).toMatchObject({ $set: { status: "ARCHIVED", deletedAt: expect.any(Date) } });
  edit.mockResolvedValue(null);
  await patch(path + "/status").send({ status: "ACTIVE" }).expect(404);
  await patch(path).send({ businessName: "Other" }).expect(404);
  await remove().expect(404);
  for (const [filter] of edit.mock.calls) {
    expect(filter).toEqual({ _id: row._id, deletedAt: null, status: { $ne: "ARCHIVED" } });
  }
});

describe("client logos and permanent QR", () => {
  let root: string;
  let storage: ReturnType<typeof localLogos>;
  let current: typeof row;
  let png: Buffer;
  const logo = path + "/logo";
  const qr = path + "/qr";
  const upload = () => request(app).post(logo).set("Cookie", cookie).set(headers);
  const send = (data = png, filename = "logo.png", contentType = "image/png") =>
    upload().attach("logo", data, { filename, contentType });
  const clear = () => request(app).delete(logo).set("Cookie", cookie).set(headers);

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "ccrs-logo-"));
    storage = localLogos(root);
    app = createApp(config, storage);
    png = await QRCode.toBuffer("fixture");
    current = { ...row };
    vi.spyOn(collection, "findOne").mockImplementation(async (filter) => {
      if (filter.logoUrl && filter.logoUrl !== current.logoUrl) return null;
      if (current.status === "ARCHIVED" && filter.deletedAt === null) return null;
      return { ...current };
    });
    vi.spyOn(collection, "findOneAndUpdate").mockImplementation(async (filter, update) => {
      if (filter.logoUrl !== undefined && filter.logoUrl !== current.logoUrl) return null;
      if ("$set" in update) Object.assign(current, update.$set);
      return { ...current };
    });
  });

  afterEach(async () => {
    app = createApp(config);
    await rm(root, { recursive: true, force: true });
  });

  it("validates the permanent frontend origin", () => {
    for (const url of [undefined, "ftp://example.test", "https://user@example.test",
      "https://example.test/path", "http://example.test", "https://example.test?redirect=x"]) {
      expect(appSchema.safeParse({ ...config, NODE_ENV: "production", PUBLIC_FRONTEND_URL: url }).success).toBe(false);
    }
  });

  it("requires authentication and protects mutations before writing", async () => {
    await request(app).get(qr).expect(401);
    await request(app).post(logo).expect(401);
    await request(app).delete(logo).expect(401);
    await upload().unset("X-CSRF-Protection").attach("logo", png, "logo.png").expect(403);
    await clear().set("Origin", "https://other.example").expect(403);
    expect(await readdir(root)).toEqual([]);
  });

  it("uploads, serves, replaces and removes only the linked file", async () => {
    const first = (await send().expect(200)).body.client.logoUrl;
    expect(first).toMatch(/^\/api\/v1\/assets\/logos\/[a-f0-9-]{36}\.png$/);
    const asset = await request(app).get(first).expect("Content-Type", "image/png").expect(200);
    expect(asset.body.subarray(0, 8)).toEqual(png.subarray(0, 8));
    await request(app).get("/api/v1/assets/logos/%2e%2e%2f.env").expect(404);
    const second = (await send(await QRCode.toBuffer("other")).expect(200)).body.client.logoUrl;
    expect(first).not.toBe(second);
    expect(await readdir(root)).toEqual([second.split("/").pop()]);
    await request(app).get(first).expect(404);
    await clear().expect(204);
    expect(current.logoUrl).toBeNull();
    expect(actions()).toEqual(["LOGO_UPLOADED", "LOGO_REPLACED", "LOGO_REMOVED"]);
    expect(await readdir(root)).toEqual([]);
    await request(app).get(second).expect(404);
  });

  it("rejects forged, malformed, oversized and unsafe uploads", async () => {
    await send(Buffer.from("not png")).expect(400);
    await send(png.subarray(0, -12)).expect(400);
    await send(Buffer.concat([png, Buffer.from("trailing")])).expect(400);
    await send(png, "logo.exe").expect(400);
    await send(png, "file.exe.png").expect(400);
    // The attachment helper strips paths. Send the hostile header verbatim.
    await upload().set("Content-Type", "multipart/form-data; boundary=boundary").send(Buffer.concat([
      Buffer.from('--boundary\r\nContent-Disposition: form-data; name="logo"; filename="../escape.png"\r\n'),
      Buffer.from("Content-Type: image/png\r\n\r\n"), png, Buffer.from("\r\n--boundary--\r\n"),
    ])).expect(400);
    await send(png, "logo.png", "text/plain").expect(400);
    await send(Buffer.alloc(2 * 1024 * 1024 + 1)).expect(413);
    const huge = Buffer.from(png);
    huge.writeUInt32BE(2049, 16);
    huge.writeUInt32BE(crc32(huge.subarray(12, 29)), 29);
    await send(huge).expect(400);
    expect(await readdir(root)).toEqual([]);
  });

  it("preserves previous logos on storage failure, failed writes and conflicts", async () => {
    const old = (await send().expect(200)).body.client.logoUrl;
    vi.spyOn(storage, "put").mockRejectedValueOnce(new Error(root));
    const failed = await send().expect(500);
    expect(failed.text).not.toContain(root);
    vi.mocked(collection.findOneAndUpdate).mockRejectedValueOnce(new Error("write failed"));
    await send().expect(500);
    vi.mocked(collection.findOneAndUpdate).mockResolvedValueOnce(null);
    await send().expect(409);
    expect(current.logoUrl).toBe(old);
    expect(await readdir(root)).toEqual([old.split("/").pop()]);
    await request(app).get(old).expect(200);
  });

  it("blocks archived clients and hides their logos", async () => {
    const old = (await send().expect(200)).body.client.logoUrl;
    current.status = "ARCHIVED";
    await send().expect(404);
    await clear().expect(404);
    await get(qr).expect(404);
    await request(app).get(old).expect(404);
  });

  it("keeps a 49-module QR including margins at 1024 pixels", async () => {
    current.publicId = "3a7b3974-2747-4386-832f-45f6e095b50c";
    const { body } = await get(qr).expect(200);
    expect(body.readUInt32BE(16)).toBe(1024);
    expect(body.readUInt32BE(20)).toBe(1024);
  });

  it("downloads a permanent 1024px QR across profile, status and logo changes", async () => {
    const url = config.PUBLIC_FRONTEND_URL + "/r/" + row.publicId;
    const first = await get(qr).expect(200).expect("Content-Type", "image/png")
      .expect("Content-Disposition", /attachment.*\.png/);
    expect(first.body.subarray(0, 8)).toEqual(png.subarray(0, 8));
    expect(first.body.readUInt32BE(16)).toBe(1024);
    expect(first.body.readUInt32BE(20)).toBe(1024);
    const expected = await QRCode.toBuffer(url, { width: 1024 * (1 + Number.EPSILON), margin: 4, errorCorrectionLevel: "H" });
    expect(first.body.equals(expected)).toBe(true);
    await patch(path).send({ businessName: "Renamed", googleReviewUrl: "https://g.page/r/changed/review" }).expect(200);
    await patch(path + "/status").send({ status: "INACTIVE" }).expect(200);
    await send().expect(200);
    expect((await get(path).expect(200)).body.client).toMatchObject({
      publicUrl: url, publicId: row.publicId, clientId: row.clientId, businessName: "Renamed", status: "INACTIVE",
    });
    expect((await get(qr).expect(200)).body.equals(first.body)).toBe(true);
    expect(await readdir(root)).toHaveLength(1);
  });
});

describe("admin client history", () => {
  const cursor = (rows: unknown[]) => ({ toArray: async () => rows }) as never;
  const log = { _id: new mongoose.Types.ObjectId(), clientId: row._id, actorType: "SUPER_ADMIN",
    actorId: "super-admin", action: "PROFILE_UPDATED", metadata: { fields: ["businessName"] },
    requestId: crypto.randomUUID(), createdAt: new Date(), retryKey: "private" };

  it("requires authorization and rejects invalid ranges, filters and tenant overrides", async () => {
    for (const suffix of ["/activity", "/imports"]) {
      await request(app).get(path + suffix).expect(401);
      for (const query of ["?clientId=other", "?limit=101", "?from=invalid",
        "?from=2026-01-01T00:00:00Z&to=2025-01-01T00:00:00Z"]) {
        await get(path + suffix + query).expect(400);
      }
    }
    await get(path + "/activity?action=UNKNOWN").expect(400);
    await get(path + "/imports?outcome=UNKNOWN").expect(400);
    await get(path + "?includeArchived=1").expect(400);
  });

  it("scopes both activity queries to the client, action and half-open time range", async () => {
    vi.spyOn(collection, "findOne").mockResolvedValueOnce(row).mockResolvedValue(null);
    const find = vi.spyOn(Activity.collection, "find").mockReturnValue(cursor([
      { ...log, metadata: { ...log.metadata, password: "private" } },
    ]));
    const count = vi.spyOn(Activity.collection, "countDocuments").mockResolvedValue(2);
    const from = "2025-01-01T00:00:00Z", to = "2027-01-01T00:00:00Z";
    const res = await get(path + "/activity").query({ from, to, action: log.action, page: 2, limit: 1 }).expect(200);
    const filter = { clientId: row._id, action: log.action, createdAt: { $gte: new Date(from), $lt: new Date(to) } };
    expect(find.mock.calls[0]![0]).toEqual(filter);
    expect(count.mock.calls[0]![0]).toEqual(filter);
    expect(find.mock.calls[0]![1]).toMatchObject({ sort: { createdAt: -1, _id: -1 }, skip: 1, limit: 1 });
    expect(res.body.pagination).toEqual({ page: 2, limit: 1, total: 2, pages: 2 });
    expect(res.body.activities[0].metadata).toEqual(log.metadata);
    expect(res.text).not.toContain("private");
    await get(base + "/" + new mongoose.Types.ObjectId() + "/activity").expect(404);
    expect(find).toHaveBeenCalledOnce();
  });

  it("retains archived profiles and prior imports without enabling mutations", async () => {
    const archived = { ...row, status: "ARCHIVED", deletedAt: new Date() };
    vi.spyOn(collection, "findOne").mockImplementation(async filter => "deletedAt" in filter ? null : archived);
    vi.spyOn(collection, "findOneAndUpdate").mockResolvedValue(null);
    vi.mocked(Activity.collection.findOne).mockResolvedValue(log);
    vi.mocked(ImportBatch.collection.aggregate).mockReturnValue(cursor([{ total: 2, successful: 1 }]));
    const find = vi.spyOn(ImportBatch.collection, "find").mockReturnValue(cursor([{
      _id: log._id, outcome: "SUCCEEDED", recordCount: 3, categoryCounts: [{ categoryId: "food", count: 3 }],
      digest: "private",
    }]));
    vi.spyOn(ImportBatch.collection, "countDocuments").mockResolvedValue(1);
    await get(path).expect(404);
    const result = await get(path + "?includeArchived=true").expect(200);
    expect(result.body.client).toMatchObject({ status: "ARCHIVED", inventoryState: "SUPPRESSED",
      inventory: { available: 0, categories: [] }, latestActivity: { action: log.action },
      importSummary: { total: 2, successful: 1 } });
    const history = await get(path + "/imports?outcome=SUCCEEDED").expect(200);
    expect(find.mock.calls[0]![0]).toEqual({ clientId: row._id, outcome: "SUCCEEDED" });
    expect(history.body.imports[0]).toMatchObject({ batchId: String(log._id), recordCount: 3 });
    expect(history.text).not.toContain("private");
    await patch(path + "?includeArchived=true").send({ businessName: "Blocked" }).expect(404);
    expect(actions()).toEqual([]);
  });

  it("logs field names only and aborts duplicate retries in the mutation session", async () => {
    class TestSession {}
    const session = new TestSession() as ClientSession;
    vi.mocked(mongoose.connection.transaction).mockImplementation(work => work(session));
    const key = crypto.randomUUID();
    const update = vi.spyOn(collection, "findOneAndUpdate").mockResolvedValue(row);
    const insert = vi.mocked(Activity.collection.insertOne);
    const run = () => patch(path).set("Idempotency-Key", key).send({ ownerName: "Sensitive Name" });
    const res = await run().expect(200);
    const [doc, options] = insert.mock.calls[0]!;
    expect(doc).toMatchObject({ clientId: row._id, action: "PROFILE_UPDATED", actorId: "super-admin",
      requestId: res.headers["x-request-id"], metadata: { fields: ["ownerName"] } });
    expect(JSON.stringify(doc)).not.toContain("Sensitive Name");
    expect(options?.session).toBe(session);
    expect(update).toHaveBeenCalledWith(expect.anything(), expect.anything(),
      expect.objectContaining({ session: options?.session }));
    insert.mockRejectedValueOnce(Object.assign(new Error("duplicate"), { code: 11000 }));
    await run().expect(409);
    expect(insert.mock.calls[1]![0].retryKey).toBe(doc.retryKey);
    expect(Activity.schema.indexes()).toContainEqual([{ retryKey: 1 }, expect.objectContaining({ unique: true })]);
    await patch(path).set("Idempotency-Key", "invalid").send({ ownerName: "Test" }).expect(400);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("propagates log failure before transaction commit and hides internal errors", async () => {
    let committed = false;
    vi.mocked(mongoose.connection.transaction).mockImplementation(async work => {
      const result = await work({} as ClientSession);
      committed = true;
      return result;
    });
    vi.spyOn(collection, "findOneAndUpdate").mockResolvedValue(row);
    vi.mocked(Activity.collection.insertOne).mockRejectedValue(new Error("private"));
    const res = await patch(path).send({ businessName: "Changed" }).expect(500);
    expect(committed).toBe(false);
    expect(res.text).not.toContain("private");
  });

  it("preserves the conflict during Mongoose rollback of strict activity metadata", async () => {
    // Exercise real session bookkeeping without opening a database connection.
    vi.mocked(mongoose.connection.transaction).mockRestore();
    const driver = new mongoose.mongo.MongoClient("mongodb://127.0.0.1:27017");
    try {
      vi.spyOn(mongoose.connection, "startSession").mockResolvedValue(driver.startSession());
      vi.spyOn(collection, "findOneAndUpdate").mockResolvedValue(row);
      vi.mocked(Activity.collection.insertOne).mockRejectedValueOnce(
        Object.assign(new Error("duplicate"), { code: 11000 }));
      const res = await patch(path).set("Idempotency-Key", crypto.randomUUID())
        .send({ businessName: "Retry" }).expect(409);
      expect(res.body.error.code).toBe("DUPLICATE_OPERATION");
    } finally {
      await driver.close();
    }
  });

  it("blocks edits and deletion of history", async () => {
    await expect(Activity.updateOne({}, { action: "CLIENT_CREATED" })).rejects.toThrow("append-only");
    await expect(Activity.deleteMany({})).rejects.toThrow("append-only");
  });
});

const validLinks = [
  "https://g.page/r/Example_ID/review", "https://search.google.com/local/writereview?placeid=abc",
  "https://search.google.com/local/writereview", "https://google.com/search?q=shop",
  "https://www.google.com/search?q=shop&biw=1440#lrd=0x123:0x456,3,,,,",
  "https://google.co.in/search?q=tea", "https://www.google.co.in/maps/place/A%20B",
  "https://maps.google.com/?cid=123", "https://maps.app.goo.gl/AbC?x=%2F%3D#xy",
  "https://goo.gl/maps/AbC", "https://share.google/Ab_C", "https://business.google.com/profile",
  "https://www.google.com/maps/place/shop/data=" + "a".repeat(1980),
];
const invalidLinks = [
  "https://goo.gl/abc", "https://goo.gl/mapsfake/abc", "https://google.com.evil.test/",
  "https://evilgoogle.com/", "https://user@google.com/", "https://google.com:444/",
  "http://g.page/shop", "javascript:alert(1)", "https://", "https://google.com/maps/%ZZ",
  "https://google.com/url?q=x", "https://www.google.co.in/%75rl?url=x",
  "https://www.google.com/local_url?q=x", "https://google.com/imgres?imgurl=x",
  "https://maps.google.com/redirect?url=x", "https://google.com/pagead/aclk?x=y",
  "https://www.google.com/maps/" + "a".repeat(2048),
];

it("preserves Google links on creation and update", async () => {
  const insert = vi.spyOn(collection, "insertOne").mockResolvedValue({ acknowledged: true, insertedId: row._id });
  const edit = vi.spyOn(collection, "findOneAndUpdate").mockResolvedValue(row);
  for (const googleReviewUrl of validLinks) {
    await post().send({ ...input, googleReviewUrl: " " + googleReviewUrl + " " }).expect(201);
    expect(insert.mock.calls.at(-1)![0]).toMatchObject({ googleReviewUrl });
    await patch(path).send({ googleReviewUrl }).expect(200);
    expect(edit.mock.calls.at(-1)![1]).toMatchObject({ $set: { googleReviewUrl } });
  }
});

it("rejects unsafe Google links on creation and update", async () => {
  for (const googleReviewUrl of invalidLinks) {
    await post().send({ ...input, googleReviewUrl }).expect(400);
    await patch(path).send({ googleReviewUrl }).expect(400);
  }
});

const restore = () => request(app).post(path + "/restore").set("Cookie", cookie).set(headers);
const permanent = () => request(app).delete(path + "/permanent").set("Cookie", cookie).set(headers);
const confirmation = { clientId: row.clientId };
const archived = { ...row, status: "ARCHIVED", deletedAt: new Date() };

it("restores only an archived client without rewriting business or inventory fields", async () => {
  const update = vi.spyOn(collection, "findOneAndUpdate").mockResolvedValue({ ...row, status: "INACTIVE", deletedAt: null });
  const response = await restore().expect(200);
  expect(response.body.client).toMatchObject({ id: String(row._id), publicId: row.publicId,
    clientId: row.clientId, status: "INACTIVE", deletedAt: null });
  expect(update.mock.calls[0]![0]).toEqual({ _id: row._id, status: "ARCHIVED", deletedAt: { $ne: null } });
  expect(update.mock.calls[0]![1]).toMatchObject({ $set: { deletedAt: null, status: "INACTIVE" } });
  expect(alerts.syncAlert).toHaveBeenCalledWith(row._id, expect.anything());
  expect(actions()).toEqual(["CLIENT_RESTORED"]);
});

it.each(["ACTIVE", "INACTIVE"])("rejects restore and permanent deletion for %s", async status => {
  vi.spyOn(collection, "findOneAndUpdate").mockResolvedValue(null);
  vi.spyOn(collection, "findOneAndDelete").mockResolvedValue(null);
  vi.spyOn(collection, "findOne").mockImplementation(async filter => filter.status ? null : { ...row, status });
  const deletion = vi.spyOn(Category.collection, "deleteMany");
  await restore().expect(409);
  await permanent().send(confirmation).expect(409);
  expect(deletion).not.toHaveBeenCalled();
  expect(actions()).toEqual([]);
});

it("requires strict confirmation and rejects a mismatch without cascading", async () => {
  const claim = vi.spyOn(collection, "findOneAndDelete").mockResolvedValue(null);
  vi.spyOn(collection, "findOne").mockResolvedValue(archived);
  await permanent().send({}).expect(400);
  await permanent().send({ ...confirmation, force: true }).expect(400);
  expect(claim).not.toHaveBeenCalled();
  const mismatch = { clientId: row.clientId + " " };
  await permanent().send(mismatch).expect(400);
  expect(claim.mock.calls[0]![0]).toMatchObject(mismatch);
});

function mockCascade() {
  vi.spyOn(collection, "findOneAndDelete").mockResolvedValue(archived);
  return [Category, ReviewDraft, ImportBatch, PromptEvent, Notification, Activity].map(model =>
    vi.spyOn(model.collection, "deleteMany").mockResolvedValue({ acknowledged: true, deletedCount: 1 }));
}

it("scopes all six deletions and the content-free audit to the claimed client and transaction", async () => {
  const writes = mockCascade();
  const audit = vi.spyOn(ClientDeletion.collection, "insertOne").mockResolvedValue({ acknowledged: true, insertedId: row._id });
  await permanent().send(confirmation).expect(204);
  const options = expect.objectContaining({ session: lifecycleSession });
  expect(collection.findOneAndDelete).toHaveBeenCalledWith(
    { _id: row._id, ...confirmation, status: "ARCHIVED", deletedAt: { $ne: null } }, options);
  for (const write of writes) expect(write).toHaveBeenCalledWith({ clientId: row._id }, options);
  expect(audit).toHaveBeenCalledWith({ _id: row._id, actorId: "super-admin", deletedAt: expect.any(Date) }, options);
});

it("propagates a cascade failure to the transaction and never runs external cleanup", async () => {
  const writes = mockCascade();
  vi.mocked(collection.findOneAndDelete).mockResolvedValue({ ...archived, logoUrl: "/api/v1/assets/logos/" + crypto.randomUUID() + ".png" });
  writes[2]!.mockRejectedValueOnce(new Error("rollback"));
  const lookup = vi.spyOn(collection, "findOne");
  await permanent().send(confirmation).expect(500);
  expect(writes[3]).not.toHaveBeenCalled();
  expect(lookup).not.toHaveBeenCalled();
});

it("allows only one archived claim when restoration and deletion compete", async () => {
  mockCascade();
  let state: string = "ARCHIVED";
  vi.spyOn(collection, "findOneAndUpdate").mockImplementation(async filter => {
    if (filter.status !== state) return null;
    state = "INACTIVE";
    return { ...row, status: state, deletedAt: null };
  });
  vi.mocked(collection.findOneAndDelete).mockImplementation(async filter => {
    if (filter.status !== state) return null;
    state = "DELETED";
    return archived;
  });
  vi.spyOn(collection, "findOne").mockImplementation(async filter =>
    state === "DELETED" || (filter.status && filter.status !== state) ? null : row);
  const audit = vi.spyOn(ClientDeletion.collection, "insertOne").mockResolvedValue({ acknowledged: true, insertedId: row._id });
  const [restored, deleted] = await Promise.all([restore(), permanent().send(confirmation)]);
  expect([[200, 409], [404, 204]]).toContainEqual([restored.status, deleted.status]);
  expect(audit.mock.calls.length + actions().length).toBe(1);
});

it.each([true, false])("checks logo references after commit and tolerates storage failures (shared=%s)", async shared => {
  mockCascade();
  const key = crypto.randomUUID() + ".png";
  const logoUrl = "/api/v1/assets/logos/" + key;
  vi.mocked(collection.findOneAndDelete).mockResolvedValue({ ...archived, logoUrl });
  vi.spyOn(ClientDeletion.collection, "insertOne").mockResolvedValue({ acknowledged: true, insertedId: row._id });
  let committed = false;
  vi.mocked(mongoose.connection.transaction).mockImplementation(async work => {
    const result = await work(lifecycleSession);
    committed = true;
    return result;
  });
  const lookup = vi.spyOn(collection, "findOne").mockImplementation(async () => shared ? { _id: new mongoose.Types.ObjectId() } : null);
  const removeAsset = vi.fn(async () => { throw new Error("provider offline"); });
  const local = createApp(config, { ...localLogos(), remove: removeAsset });
  await request(local).delete(path + "/permanent").set("Cookie", cookie).set(headers).send(confirmation).expect(204);
  expect(committed).toBe(true);
  expect(lookup.mock.calls[0]![0]).toEqual({ logoUrl });
  if (shared) expect(removeAsset).not.toHaveBeenCalled();
  else expect(removeAsset).toHaveBeenCalledWith(key);
});
