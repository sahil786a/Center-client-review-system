import jwt from "jsonwebtoken";
import { Types } from "mongoose";
import request from "supertest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { Admin, Session } from "../../src/modules/auth/models.js";
import { Enquiry } from "../../src/modules/enquiries/model.js";

const logs = vi.hoisted(() => [] as string[]);
vi.mock("../../src/config/logger.js", async () => {
  const { pino } = await import("pino");
  return { logger: pino({}, { write: (line: string) => { logs.push(line); } }) };
});

const config = { NODE_ENV: "test" as const, JWT_SECRET: crypto.randomUUID(),
  CORS_ORIGIN: "https://admin.example", PUBLIC_FRONTEND_URL: "https://public.example" };
let app: ReturnType<typeof createApp>;
const publicPath = "/api/v1/public/enquiries";
const admin = "/api/v1/admin/enquiries";
const input = { name: "  Example   Person ", email: " Person@example.org ",
  contactNumber: "+44 (20) 7946-0123", description: "Private enquiry text" };
const row = { ...input, _id: new Types.ObjectId(), status: "NEW", adminNotes: "Internal notes",
  submissionKey: "private-key", createdAt: new Date(), updatedAt: new Date() };
const path = admin + "/" + row._id;
const db = Enquiry.collection;
const cursor = (data: unknown[]) => ({ toArray: async () => data }) as never;
let headers: Record<string, string>;
const submit = () => request(app).post(publicPath).set("Origin", config.PUBLIC_FRONTEND_URL);
const get = (url: string) => request(app).get(url).set(headers);
const patch = (suffix: string) => request(app).patch(path + suffix).set(headers);

beforeEach(() => {
  logs.length = 0;
  app = createApp(config);
  const access = jwt.sign({ sub: "super-admin", sid: crypto.randomUUID() }, config.JWT_SECRET,
    { audience: "access", issuer: "ccrs", expiresIn: 60 });
  headers = { Cookie: "access=" + access, Origin: config.CORS_ORIGIN, "X-CSRF-Protection": "1" };
  vi.spyOn(Session.collection, "findOne").mockResolvedValue({ _id: "session" });
  vi.spyOn(Admin.collection, "findOne").mockResolvedValue({ _id: "super-admin", role: "SUPER_ADMIN" });
  vi.spyOn(db, "insertOne").mockImplementation(async doc => ({ acknowledged: true, insertedId: doc._id! }));
});
afterEach(() => { vi.restoreAllMocks(); });

it("normalizes public input, sets NEW defaults and returns only an acknowledgement", async () => {
  const result = await submit().send(input).expect(201).expect("Cache-Control", /no-store/)
    .expect("Access-Control-Allow-Origin", config.PUBLIC_FRONTEND_URL);
  expect(result.body).toEqual({ received: true });
  expect(vi.mocked(db.insertOne).mock.calls[0]![0]).toMatchObject({
    name: "Example Person", email: "person@example.org", contactNumber: "+442079460123",
    description: input.description, status: "NEW", contactedAt: null, closedAt: null,
    adminNotes: "", submissionKey: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  expect(logs.length).toBeGreaterThan(0);
  for (const value of Object.values(input)) expect(logs.join("")).not.toContain(value.trim());
});

it.each([
  { name: " " }, { email: "invalid" }, { email: { $ne: null } }, { contactNumber: "123" },
  { contactNumber: "+0123456789" }, { contactNumber: "+1-800-LETTERS" },
  { contactNumber: "1234567890123456" }, { description: undefined }, { description: "x".repeat(2001) },
  { status: "CLOSED" }, { adminNotes: "secret" }, { unexpected: 1 },
])("rejects invalid submissions and mass assignment %#", async invalid => {
  await submit().send({ ...input, ...invalid }).expect(400);
  expect(db.insertOne).not.toHaveBeenCalled();
});

it("rejects oversized or malformed requests before persistence", async () => {
  await submit().send({ ...input, description: "x".repeat(17000) }).expect(413);
  await submit().type("json").send("{").expect(400);
  await request(app).post(publicPath + "?status=NEW").send(input).expect(400);
  expect(db.insertOne).not.toHaveBeenCalled();
});

it("uses a unique normalized submission key and hides duplicate results", async () => {
  vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
  await submit().send(input).expect(201);
  const insert = vi.mocked(db.insertOne);
  insert.mockRejectedValueOnce(Object.assign(new Error("duplicate"), { code: 11000, keyPattern: { submissionKey: 1 } }));
  const retry = await submit().send({ ...input, contactNumber: "+442079460123",
    description: "private  enquiry text" }).expect(201);
  expect(retry.body).toEqual({ received: true });
  expect(insert.mock.calls[1]![0].submissionKey).toBe(insert.mock.calls[0]![0].submissionKey);
  expect(Enquiry.schema.indexes()).toContainEqual([{ submissionKey: 1 }, expect.objectContaining({ unique: true })]);
  vi.mocked(Date.now).mockReturnValue(1_800_000_600_000);
  await submit().send(input).expect(201);
  expect(insert.mock.calls[2]![0].submissionKey).not.toBe(insert.mock.calls[0]![0].submissionKey);
});

it("does not treat unrelated database errors as duplicates or expose personal data", async () => {
  vi.mocked(db.insertOne).mockRejectedValueOnce(Object.assign(new Error(input.description), { code: 11000 }));
  const res = await submit().send(input).expect(500);
  expect(res.text + logs.join("")).not.toContain(input.description);
});

it("limits submission attempts separately from other routes", async () => {
  for (let i = 0; i < 5; i++) await submit().send({}).expect(400);
  await submit().send(input).expect(429);
  await get(admin + "/bad").expect(400);
  expect(db.insertOne).not.toHaveBeenCalled();
});

it("has no public reads and requires a Super Admin session for management", async () => {
  for (const suffix of ["", "/summary", "/" + row._id]) {
    await request(app).get(publicPath + suffix).expect(404);
    await request(app).get(admin + suffix).expect(401);
  }
  for (const suffix of ["/status", "/notes"]) {
    await request(app).patch(path + suffix).expect(401);
    await patch(suffix).unset("X-CSRF-Protection").expect(403);
    await patch(suffix).set("Origin", "https://other.example").expect(403);
  }
  vi.mocked(Admin.collection.findOne).mockResolvedValue({ _id: "super-admin", role: "OTHER" });
  await get(admin).expect(403);
});

it("strictly validates filters, identifiers and mutation bodies", async () => {
  for (const suffix of ["?page=0", "?limit=101", "?search[$gt]=a", "?status=OPEN", "/summary?x=1", "/invalid"]) {
    await get(admin + suffix).expect(400);
  }
  await patch("/notes").send({ adminNotes: "x".repeat(4001) }).expect(400);
  await patch("/notes").send({ adminNotes: { $set: "unsafe" } }).expect(400);
  await patch("/status").send({ status: "CLOSED", email: "edit@example.org" }).expect(400);
  await patch("/status").send({ status: "UNKNOWN" }).expect(400);
});

it("uses literal search, status filtering and deterministic pagination with a minimal list DTO", async () => {
  const find = vi.spyOn(db, "find").mockReturnValue(cursor([row]));
  const count = vi.spyOn(db, "countDocuments").mockResolvedValue(3);
  const res = await get(admin).query({ search: "a.*", page: 2, limit: 1, status: "NEW" }).expect(200);
  const [filter, options] = find.mock.calls[0]!;
  expect(filter).toEqual({ status: "NEW", $or: [{ name: /a\.\*/i }, { email: /a\.\*/i }, { contactNumber: /a\.\*/i }] });
  expect(count.mock.calls[0]![0]).toEqual(filter);
  expect(options).toMatchObject({ sort: { createdAt: -1, _id: -1 }, skip: 1, limit: 1 });
  expect(res.body.pagination).toEqual({ page: 2, limit: 1, total: 3, pages: 3 });
  expect(res.body.enquiries[0].id).toBe(String(row._id));
  expect(res.text).not.toMatch(/submissionKey|adminNotes|description/);
});

it("returns complete authorized details without internal keys and handles missing rows", async () => {
  vi.spyOn(db, "findOne").mockResolvedValueOnce(row).mockResolvedValue(null);
  const res = await get(path).expect(200).expect("Cache-Control", /no-store/);
  expect(res.body.enquiry).toMatchObject({ adminNotes: row.adminNotes, description: row.description });
  expect(res.text).not.toContain("submissionKey");
  await get(path).expect(404);
});

it("summarizes an empty collection and populated statuses", async () => {
  const aggregate = vi.spyOn(db, "aggregate").mockReturnValue(cursor([]));
  expect((await get(admin + "/summary").expect(200)).body).toEqual({ total: 0, new: 0, contacted: 0, closed: 0 });
  aggregate.mockReturnValue(cursor([{ _id: "NEW", count: 4 }, { _id: "CLOSED", count: 2 }]));
  expect((await get(admin + "/summary").expect(200)).body).toEqual({ total: 6, new: 4, contacted: 0, closed: 2 });
});

it("uses conditional status transitions, preserves timestamps on retry and prevents reversal", async () => {
  const contacted = { ...row, status: "CONTACTED", contactedAt: new Date() };
  const closed = { ...contacted, status: "CLOSED", closedAt: new Date() };
  const update = vi.spyOn(db, "findOneAndUpdate").mockResolvedValueOnce(contacted)
    .mockResolvedValueOnce(closed).mockResolvedValue(null);
  vi.spyOn(db, "findOne").mockResolvedValue(closed);
  const set = (status: string) => patch("/status").send({ status });
  await set("CONTACTED").expect(200);
  expect(update.mock.calls[0]![0]).toMatchObject({ status: { $in: ["NEW"] } });
  expect(update.mock.calls[0]![1]).toMatchObject({ $currentDate: { contactedAt: true }, $set: { status: "CONTACTED" } });
  const result = await set("CLOSED").expect(200);
  expect(update.mock.calls[1]![0]).toMatchObject({ status: { $in: ["NEW", "CONTACTED"] } });
  expect(update.mock.calls[1]![1]).toMatchObject({ $currentDate: { closedAt: true }, $set: { status: "CLOSED" } });
  expect((await set("CLOSED").expect(200)).body).toEqual(result.body);
  await set("NEW").expect(409);
  await set("CONTACTED").expect(409);
});

it("updates or clears only private notes", async () => {
  const update = vi.spyOn(db, "findOneAndUpdate").mockResolvedValue({ ...row, adminNotes: "" });
  await patch("/notes").send({ adminNotes: "  Follow up  " }).expect(200);
  expect(update.mock.calls[0]![1]).toMatchObject({ $set: { adminNotes: "Follow up" } });
  await patch("/notes").send({ adminNotes: "" }).expect(200);
  expect(update.mock.calls[1]![1]).toMatchObject({ $set: { adminNotes: "" } });
});
