import request from "supertest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { Admin, Session } from "../../src/modules/auth/models.js";
import { tokens } from "../../src/modules/auth/tokens.js";
import { Client } from "../../src/modules/clients/model.js";

vi.mock("../../src/config/logger.js", async () => {
  const { pino } = await import("pino");
  return { logger: pino({ enabled: false }) };
});

const config = { CORS_ORIGIN: "https://admin.example.test", NODE_ENV: "test" as const,
  JWT_SECRET: crypto.randomUUID() };
const app = createApp(config);
const base = "/api/v1/admin/clients";
const input = { ownerName: "  Alex  Smith ", businessName: "Test Shop",
  googleReviewUrl: "https://g.page/r/Example_ID/review" };
const headers = { Origin: config.CORS_ORIGIN, "X-CSRF-Protection": "1" };
const row = new Client({ ...input, slug: "test-shop", clientId: "CL-1", publicId: crypto.randomUUID() }).toObject();
const path = base + "/" + row._id;
const collection = Client.collection;
let cookie: string;

beforeEach(() => {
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
    request(app).patch(path), request(app).patch(path + "/status"), request(app).delete(path)]) {
    await call.expect(401);
  }
  vi.mocked(Admin.collection.findOne).mockResolvedValue({ _id: "super-admin", role: "other" });
  await get(base).expect(403);
});

it("requires CSRF and allowed origin for mutations", async () => {
  for (const call of [post(), patch(path), patch(path + "/status"), remove()]) {
    await call.unset("X-CSRF-Protection").expect(403);
  }
  await post().set("Origin", "https://other.example").expect(403);
});

it("creates a sanitized client and retries collisions with new identifiers", async () => {
  const insert = vi.spyOn(collection, "insertOne")
    .mockRejectedValueOnce(Object.assign(new Error("duplicate"), { code: 11000 }))
    .mockResolvedValue({ acknowledged: true, insertedId: row._id });
  const res = await post().send(input).expect(201);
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
    "https://g.page@evil.test/r/x/review", "https://search.google.com/local/writereview?placeid=",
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
  expect(edit.mock.lastCall![1]).toMatchObject({ $set: { status: "ARCHIVED", deletedAt: expect.any(Date) } });
  edit.mockResolvedValue(null);
  await patch(path + "/status").send({ status: "ACTIVE" }).expect(404);
  await patch(path).send({ businessName: "Other" }).expect(404);
  await remove().expect(404);
  for (const [filter] of edit.mock.calls) {
    expect(filter).toEqual({ _id: row._id, deletedAt: null, status: { $ne: "ARCHIVED" } });
  }
});
