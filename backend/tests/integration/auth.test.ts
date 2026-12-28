import bcrypt from "bcryptjs";
import request from "supertest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { seedAdmin } from "../../src/modules/auth/seed.js";
import { serverSchema } from "../../src/config/env.js";
import { digest } from "../../src/modules/auth/tokens.js";

const state = vi.hoisted(() => ({
  session: undefined as undefined | { _id: string; refreshHash: string; expiresAt: Date },
  admin: { _id: "super-admin", email: "admin@example.test", passwordHash: "", role: "SUPER_ADMIN" },
  logs: "",
  insert: vi.fn(),
}));

vi.mock("../../src/config/logger.js", async () => {
  const { pino } = await import("pino");
  return { logger: pino({}, { write(line) { state.logs += line; } }) };
});

vi.mock("../../src/modules/auth/models.js", () => ({
  ADMIN_ID: "super-admin",
  ensureAuthIndexes: vi.fn(),
  Admin: {
    updateOne: state.insert,
    findById: () => ({ ...state.admin, select: () => state.admin }),
  },
  Session: {
    create: (row: typeof state.session) => { state.session = row; },
    exists: ({ _id }: { _id: string }) => state.session?._id === _id,
    deleteOne: ({ _id }: { _id: string }) => {
      if (state.session?._id === _id) state.session = undefined;
    },
    updateOne: (filter: { _id: string; refreshHash: string }, update: { $set: { refreshHash: string } }) => {
      const row = state.session;
      if (!row || row._id !== filter._id || row.refreshHash !== filter.refreshHash) {
        return { modifiedCount: 0 };
      }
      row.refreshHash = update.$set.refreshHash;
      return { modifiedCount: 1 };
    },
  },
}));

const origin = "https://admin.example.test";
const config = { NODE_ENV: "production" as const, PUBLIC_FRONTEND_URL: "https://public.example", JWT_SECRET: crypto.randomUUID(), CORS_ORIGIN: origin };
const credentials = { email: state.admin.email, password: crypto.randomUUID() };
state.admin.passwordHash = await bcrypt.hash(credentials.password, 4);
let app: ReturnType<typeof createApp>;
beforeEach(() => {
  state.session = undefined;
  state.admin.role = "SUPER_ADMIN";
  state.logs = "";
  app = createApp(config);
});
afterEach(() => { vi.useRealTimers(); });

const post = (path: string, cookie = "") => request(app).post("/api/v1/auth/" + path)
  .set("Origin", origin).set("X-CSRF-Protection", "1").set("Cookie", cookie);
const me = (cookie = "") => request(app).get("/api/v1/auth/me").set("Cookie", cookie);
function cookies(res: request.Response) {
  return (res.headers["set-cookie"] as unknown as string[]).map(c => c.split(";")[0]).join("; ");
}
const login = () => post("login").send(credentials).expect(204);

it("requires a secret and an exact HTTPS origin in production", () => {
  const env = { ...config, MONGODB_URI: "mongodb://localhost/test" };
  expect(serverSchema.safeParse(env).success).toBe(true);
  expect(serverSchema.safeParse({ ...env, JWT_SECRET: "" }).success).toBe(false);
  expect(serverSchema.safeParse({ ...env, CORS_ORIGIN: "http://localhost" }).success).toBe(false);
});

it("seeds only on insertion using a bcrypt hash", async () => {
  await seedAdmin({ SUPER_ADMIN_EMAIL: credentials.email, SUPER_ADMIN_PASSWORD: credentials.password });
  const [filter, update, options] = state.insert.mock.calls[0]!;
  expect(filter).toEqual({ _id: "super-admin" });
  expect(options.upsert).toBe(true);
  expect(Object.keys(update)).toEqual(["$setOnInsert"]);
  expect(await bcrypt.compare(credentials.password, update.$setOnInsert.passwordHash)).toBe(true);
});

it("issues protected cookies and exposes only the admin profile", async () => {
  const res = await login();
  expect(res.text).toBe("");
  expect(res.headers["set-cookie"]).toHaveLength(2);
  for (const cookie of res.headers["set-cookie"] as unknown as string[]) {
    expect(cookie).toMatch(/^__Host-.*Path=\/;.*HttpOnly; Secure; SameSite=Strict/);
  }
  const response = await me(cookies(res)).expect(200);
  expect(response.body).toEqual({ admin: { id: "super-admin", email: credentials.email, role: "SUPER_ADMIN" } });
  const values = cookies(res).split("; ").map(c => c.split("=")[1]!);
  expect(state.session?.refreshHash).toBe(digest(values[1]!));
  expect(state.logs).toContain("GET");
  for (const secret of [...values, credentials.password, state.admin.passwordHash, state.session!.refreshHash]) {
    expect(state.logs + response.text + res.text).not.toContain(secret);
  }
});

it("uses identical errors for wrong email and password and validates bodies", async () => {
  const a = await post("login").send({ ...credentials, email: "other@example.test" }).expect(401);
  const b = await post("login").send({ ...credentials, password: "wrong" }).expect(401);
  expect(a.body.error.message).toBe(b.body.error.message);
  expect(a.body.error.code).toBe("INVALID_CREDENTIALS");
  await post("login").send({ ...credentials, role: "admin" }).expect(400);
  await post("refresh").send({ extra: true }).expect(400);
});

it("limits repeated login attempts", async () => {
  for (let i = 0; i < 10; i++) await post("login").send({}).expect(400);
  await post("login").send(credentials).expect(429);
});

it("requires authentication and the admin role", async () => {
  await me().expect(401);
  await post("refresh").expect(401);
  const cookie = cookies(await login());
  state.admin.role = "other";
  await me(cookie).expect(403);
});

it("rejects expired access and refresh tokens", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const cookie = cookies(await login());
  vi.setSystemTime(Date.now() + 601000);
  await me(cookie).expect(401);
  const renewed = cookies(await post("refresh", cookie).expect(204));
  await me(renewed).expect(200);
  vi.setSystemTime(Date.now() + 7 * 86400000);
  await post("refresh", renewed).expect(401);
});

it("rotates refresh tokens and revokes the session on replay", async () => {
  const first = cookies(await login());
  const second = cookies(await post("refresh", first).expect(204));
  expect(second).not.toBe(first);
  await me(second).expect(200);
  await post("refresh", first).expect(401);
  await me(second).expect(401);
  await post("refresh", second).expect(401);
});

it("clears cookies and revokes access on logout", async () => {
  const cookie = cookies(await login());
  const res = await post("logout", cookie).expect(204);
  expect(String(res.headers["set-cookie"])).toContain("1970");
  await me(cookie).expect(401);
  await post("refresh", cookie).expect(401);
});

it.each(["login", "refresh", "logout"])("checks CSRF and origin on %s", async path => {
  const url = "/api/v1/auth/" + path;
  await request(app).post(url).set("Origin", origin).expect(403);
  await request(app).post(url).set("X-CSRF-Protection", "1").expect(403);
  await post(path).set("Origin", "https://evil.example").expect(403);
});

const id = "0123456789abcdef01234567";
const client = "clients/" + id;
const adminPaths = {
  get: [
    "clients", client, client + "/activity", client + "/imports", client + "/categories",
    client + "/inventory", client + "/qr", "notifications", "notifications/summary",
    "dashboard/summary", "dashboard/activity", "dashboard/inventory-alerts",
    "enquiries", "enquiries/summary", "enquiries/" + id,
  ],
  post: ["clients", client + "/logo", client + "/imports/preview", client + "/imports/replace",
    client + "/inventory/reset"],
  patch: [client, client + "/status", client + "/categories/service", "notifications/read-all",
    "notifications/" + id + "/read", "enquiries/" + id + "/status", "enquiries/" + id + "/notes"],
  delete: [client, client + "/logo"],
};

it.each(["get", "post", "patch", "delete"] as const)("checks every admin %s boundary", async method => {
  const cookie = cookies(await login());
  for (const path of adminPaths[method]) {
    const call = () => request(app)[method]("/api/v1/admin/" + path);
    await call().expect(401).expect("Cache-Control", /no-store/);
    state.admin.role = "other";
    await call().set("Cookie", cookie).set("Origin", origin).set("X-CSRF-Protection", "1").expect(403);
    state.admin.role = "SUPER_ADMIN";
    if (method !== "get") {
      await call().set("Cookie", cookie).set("Origin", origin).expect(403);
      await call().set("Cookie", cookie).set("Origin", "https://other.example")
        .set("X-CSRF-Protection", "1").expect(403);
    }
  }
});

it("prevents caching of private parser errors before route middleware", async () => {
  for (const path of ["/api/v1/admin/clients", "/api/v1/auth/login"]) {
    await request(app).post(path).type("json").send("{").expect(400).expect("Cache-Control", /no-store/);
  }
});
