import { Server } from "node:http";
import mongoose from "mongoose";
import request from "supertest";
import { afterEach, expect, it, vi } from "vitest";
import * as database from "../../src/config/database.js";
import { envSchema } from "../../src/config/env.js";

vi.mock("../../src/config/logger.js", async () => {
  const { pino } = await import("pino");
  return { logger: pino({ enabled: false }) };
});

const connect = vi.spyOn(mongoose, "connect").mockRejectedValue(new Error("Blocked"));
const listen = vi.spyOn(Server.prototype, "listen");
const { createApp } = await import("../../src/app.js");
await import("../../src/server.js");
const app = createApp({ PUBLIC_FRONTEND_URL: "https://public.example", JWT_SECRET: crypto.randomUUID(), NODE_ENV: "test", CORS_ORIGIN: "https://client.example" });

afterEach(() => { vi.restoreAllMocks(); });

it("imports without connecting or listening", () => {
  expect(connect).not.toHaveBeenCalled();
  expect(listen).not.toHaveBeenCalled();
});

it("validates required settings and defaults", () => {
  const valid = { MONGODB_URI: "mongodb://localhost/test" };
  expect(envSchema.parse(valid).PORT).toBe(3000);
  expect(envSchema.safeParse({}).success).toBe(false);
  for (const invalid of [{ PORT: "65536" }, { MONGODB_URI: "invalid" },
    { CORS_ORIGIN: "*" }, { NODE_ENV: "unknown" }]) {
    expect(envSchema.safeParse({ ...valid, ...invalid }).success).toBe(false);
  }
});

it("reports liveness independently with security headers and restricted CORS", async () => {
  await request(app).get("/api/v1/health").set("Origin", "https://client.example")
    .expect("Access-Control-Allow-Origin", "https://client.example")
    .expect("X-Content-Type-Options", "nosniff").expect(200, { status: "ok" });
  const denied = await request(app).get("/api/v1/health").set("Origin", "https://other.example");
  expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
});

it("returns 503 until connected", async () => {
  const ready = vi.spyOn(database, "databaseReady").mockReturnValue(false);
  await request(app).get("/api/v1/health/ready").expect(503);
  ready.mockReturnValue(true);
  await request(app).get("/api/v1/health/ready").expect(200, { status: "ready" });
});

it("correlates 404 responses with server-generated IDs", async () => {
  const res = await request(app).get("/unknown").set("X-Request-ID", "external").expect(404);
  expect(res.headers["x-request-id"]).toMatch(/^[a-f0-9-]{36}$/);
  expect(res.body).toEqual({ error: { code: "NOT_FOUND", message: "Route not found",
    requestId: res.headers["x-request-id"] } });
});

it("hides unexpected error details", async () => {
  vi.spyOn(database, "databaseReady").mockImplementation(() => { throw new Error("secret"); });
  const res = await request(app).get("/api/v1/health/ready").expect(500);
  expect(res.body).toEqual({ error: { code: "INTERNAL_ERROR", message: "Internal server error",
    requestId: res.headers["x-request-id"] } });
});

it("rejects malformed and oversized JSON", async () => {
  await request(app).post("/").type("json").send("{").expect(400);
  await request(app).post("/").send({ data: "x".repeat(102400) }).expect(413);
});
