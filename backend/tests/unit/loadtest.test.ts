import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterEach, expect, it, vi } from "vitest";
import { checkCapacity, stages, target } from "../../scripts/loadtest/guards.js";
import { cleanup, fixture, owner, type Tenant } from "../../scripts/loadtest/fixtures.js";
import { stats, traffic } from "../../scripts/loadtest/traffic.js";
import { validateImport } from "../../src/modules/imports/validation.js";

afterEach(() => { vi.restoreAllMocks(); });

const uri = "mongodb://127.0.0.1:27017/ccrs_loadtest?replicaSet=rs0";
it("requires an explicit test target and never falls back to the application connection", () => {
  expect(() => target({ NODE_ENV: "test", MONGODB_URI: uri })).toThrow();
  for (const env of ["production", "development", ""]) {
    expect(() => target({ NODE_ENV: env, LOADTEST_MONGODB_URI: uri })).toThrow();
  }
  for (const name of ["ccrs_development", "ccrs_production", "hotel_review_management", "test",
    "ccrs_loadtest/extra", "ccrs_loadtest?dbName=other", "ccrs_loadtest#suffix"]) {
    expect(() => target({ NODE_ENV: "test", LOADTEST_MONGODB_URI: "mongodb://localhost/" + name })).toThrow();
  }
  for (const bad of [uri.replace("rs0", "other"), uri + "&proxyHost=example.org", uri.replace("127.0.0.1", "localhost"),
    uri.replace("ccrs_loadtest", "ccrs_development"), uri.replace("127.0.0.1", "127.0.0.1,other")]) {
    expect(() => target({ NODE_ENV: "test", LOADTEST_MONGODB_URI: bad })).toThrow();
  }
  const safe = target({ NODE_ENV: "test", LOADTEST_MONGODB_URI: uri });
  const client = new mongoose.mongo.MongoClient(safe);
  expect(client.options).toMatchObject({ dbName: "ccrs_loadtest", maxPoolSize: 10, monitorCommands: true, directConnection: true, replicaSet: "rs0" });
});

it("refuses cleanup without matching effective database identity and a precise run marker", async () => {
  const collection = vi.fn();
  vi.spyOn(mongoose, "connection", "get").mockReturnValue({
    name: "ccrs_loadtest", db: { databaseName: "other", collection },
  } as unknown as mongoose.Connection);
  await expect(cleanup(randomUUID())).rejects.toThrow("Database mismatch");
  expect(collection).not.toHaveBeenCalled();
  expect(() => owner("")).toThrow();
  expect(() => owner("*")).toThrow();
});

it("checks local disk, CPU and active paging before progressing", () => {
  expect(() => checkCapacity(6000, 5, 30, 0)).not.toThrow();
  expect(() => checkCapacity(5000, 5, 30, 0)).toThrow();
  expect(() => checkCapacity(6000, 1, 75, 0)).toThrow();
  expect(() => checkCapacity(6000, 1, 30, 8)).toThrow();
});

it("generates bounded valid inventory batches with identifiable neutral prompts", () => {
  expect(stages.map(s => [s.clients * 1000, s.users])).toEqual([
    [10000, 5], [50000, 10], [100000, 25], [200000, 50], [300000, 100],
  ]);
  for (const n of [1, 10]) {
    const { data, importedUsed, ref, category } = fixture(n);
    const { inventory, preview } = validateImport(Buffer.from(JSON.stringify(data)));
    expect(preview.valid).toBe(true);
    expect(inventory.records).toHaveLength(1000);
    expect(inventory.records.filter(row => row.isUsed)).toHaveLength(importedUsed);
    expect(inventory.records.every(row => row.text.startsWith(ref + " ") && row.category === category)).toBe(true);
  }
});

it("reports 429 and 5xx separately from successful request percentiles", () => {
  const samples = Array.from({ length: 100 }, (_, i) => ({ route: "detail" as const, status: 200, ms: i + 1 }));
  const report = stats([...samples, { route: "use", status: 429, ms: 1 }, { route: "profile", status: 500, ms: 2000 }]);
  expect(report).toMatchObject({ requests: 102, successful: 100, limited: 1, serverErrors: 1,
    median: 50, p95: 95, p99: 99 });
  expect(stats([]).p95).toBeNull();
});

it("halts the HTTP mix on a mismatched public identity", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const api = vi.fn(async () => ({ status: 200, data: { businessName: "other" } }));
  const tenant: Tenant = { id: "1", publicId: "2", batch: "3", category: "visit_1", ref: "LT-1", importedUsed: 0 };
  const result = await traffic(api, [tenant], 1, () => {});
  expect(result.failure).toMatchObject({ message: "Tenant response mismatch" });
  expect(result.stable).toBe(false);
  expect(api).toHaveBeenCalledOnce();
});
