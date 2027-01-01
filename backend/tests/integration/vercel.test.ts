import mongoose from "mongoose";
import request from "supertest";
import { beforeEach, expect, it, vi } from "vitest";
import { serverless } from "../../api/index.js";
import { approvedAtlasUri, connectApprovedAtlas } from "../../src/config/atlas.js";
import { ensureIndexes } from "../../src/indexes.js";
import { scheduledReconciliation } from "../../src/modules/notifications/reconcile.js";

vi.mock("../../src/config/atlas.js", async importOriginal => ({
  ...await importOriginal<typeof import("../../src/config/atlas.js")>(),
  connectApprovedAtlas: vi.fn(),
}));
vi.mock("../../src/config/database.js", () => ({ databaseReady: () => true, disconnectDatabase: async () => {} }));
vi.mock("../../src/indexes.js", () => ({ ensureIndexes: vi.fn() }));
vi.mock("../../src/providers/storage/gridfs.js", () => ({ gridLogos: {}, ensureLogoIndexes: vi.fn() }));
vi.mock("../../src/middleware/shared-limit.js", async importOriginal => ({
  ...await importOriginal<typeof import("../../src/middleware/shared-limit.js")>(),
  ensureLimitIndex: vi.fn(),
}));
vi.mock("../../src/modules/notifications/reconcile.js", () => ({ scheduledReconciliation: vi.fn() }));

const host = "fixture.mongodb.net";
const uri = "mongodb+srv://fixture:fixture@" + host + "/ccrs_development";
const config = {
  NODE_ENV: "production", VERCEL_ENV: "production", MONGODB_URI: uri,
  APPROVED_ATLAS_HOST: host, APPROVED_DATABASE: "ccrs_development",
  JWT_SECRET: crypto.randomUUID(), CRON_SECRET: crypto.randomUUID(),
  CORS_ORIGIN: "https://admin.example.org", PUBLIC_FRONTEND_URL: "https://admin.example.org",
};
const health = "/api/v1/health";
const ready = health + "/ready";
beforeEach(() => { vi.clearAllMocks(); });

it("rejects other targets, overrides and preview deployments before connecting", async () => {
  for (const invalid of [uri + "2", uri + "?dbName=other", uri + "?tls=false",
    uri.replace(host, "other.mongodb.net"), uri.replace("ccrs_development", "hotel_review_management")]) {
    expect(() => approvedAtlasUri(invalid, host)).toThrow();
  }
  await request(serverless({ ...config, VERCEL_ENV: "preview" })).get(ready).expect(503);
  expect(connectApprovedAtlas).not.toHaveBeenCalled();
});

it("shares cold initialization and reuses the pool for warm calls", async () => {
  const app = serverless(config);
  await request(app).get(health).expect(200);
  expect(connectApprovedAtlas).not.toHaveBeenCalled();
  await Promise.all([request(app).get(ready).expect(200), request(app).get(ready).expect(200)]);
  await request(app).get("/api/v1/admin/clients").expect(401);
  expect(connectApprovedAtlas).toHaveBeenCalledOnce();
  expect(ensureIndexes).toHaveBeenCalledOnce();
});

it("can retry after initial failure and protects the scheduled function", async () => {
  const app = serverless(config);
  const job = "/api/internal/reconcile";
  await request(app).get(job).expect(401);
  expect(connectApprovedAtlas).not.toHaveBeenCalled();
  vi.mocked(connectApprovedAtlas).mockRejectedValueOnce(new Error("unavailable"));
  await request(app).get(ready).expect(503);
  await request(app).get(job).set("Authorization", "Bearer " + config.CRON_SECRET).expect(204);
  expect(connectApprovedAtlas).toHaveBeenCalledTimes(2);
  expect(scheduledReconciliation).toHaveBeenCalledOnce();
});

it("shares login quota using the platform IP and ignores arbitrary forwarding headers", async () => {
  const keys: string[] = [];
  const counters = {
    async findOneAndUpdate(filter: { _id: string }) {
      keys.push(filter._id);
      return { hits: 11, expiresAt: new Date(Date.now() + 60_000) };
    },
  };
  const connection = vi.spyOn(mongoose, "connection", "get").mockReturnValue({
    db: { collection: () => counters },
  } as unknown as mongoose.Connection);
  try {
    for (const forwarded of ["192.0.2.1", "192.0.2.2"]) {
      await request(serverless(config)).post("/api/v1/auth/login")
        .set("Origin", config.CORS_ORIGIN).set("X-CSRF-Protection", "1")
        .set("x-vercel-forwarded-for", "192.0.2.10").set("x-forwarded-for", forwarded)
        .send({}).expect(429);
    }
    expect(keys[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(keys[1]).toBe(keys[0]);
  } finally {
    connection.mockRestore();
  }
});
