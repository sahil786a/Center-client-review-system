import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import test from "node:test";

test("preflight only accepts the isolated URI", () => {
  for (const name of ["ccrs_development", "ccrs_production", "hotel_review_management", "ccrs_loadtest",
    "ccrs_predeploy_test?dbName=production", "ccrs_predeploy_test"]) {
    const env = { PREDEPLOY_MONGODB_URI: "mongodb://fixture:fixture@localhost/" + name };
    const result = spawnSync(process.execPath, ["scripts/verify-predeploy.mjs"], { env });
    assert.equal(result.status, name === "ccrs_predeploy_test" ? 0 : 1, name);
  }
});

test("dry run scopes evidence by tenant, batch and epoch and reports only missing changes", () => {
  const clientId = "a".repeat(24), batchId = "b".repeat(24), activeBatchId = "c".repeat(24);
  const contentHash = "d".repeat(64);
  const old = { clientId, batchId, draftId: "old" };
  const active = { ...old, batchId: activeBatchId, draftId: "new", contentHash, isUsed: false };
  const data = { clientId, activeBatchId, inventoryEpoch: 1,
    uses: [{ ...old, epoch: 1 }, { ...old, epoch: 0 }, { ...old, epoch: 1, draftId: "unknown" }],
    evidence: [{ ...old, contentHash }], active: [active], retired: [] };
  const run = () => spawnSync(process.execPath, ["scripts/reconcile-dry-run.mjs", "--dry-run"],
    { input: JSON.stringify(data), encoding: "utf8" });
  assert.deepEqual(JSON.parse(run().stdout),
    { dryRun: true, beforeReset: 1, unresolved: 1, retiredHashes: 1, activeFlags: 1 });
  active.isUsed = true;
  data.retired.push({ clientId, batchId, contentHash });
  assert.equal(JSON.parse(run().stdout).retiredHashes, 0);
  assert.equal(JSON.parse(run().stdout).activeFlags, 0);
  active.clientId = batchId;
  assert.equal(run().status, 1);
});
