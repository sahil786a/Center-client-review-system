// Offline, one tenant per approved snapshot. No DB connector or write mode.
import { readFileSync } from "node:fs";
import { z } from "zod";

const id = z.string().regex(/^[a-f0-9]{24}$/);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const epoch = z.int().nonnegative();
const key = z.strictObject({ clientId: id, batchId: id, draftId: z.string().min(1) });
const schema = z.strictObject({
  clientId: id, activeBatchId: id, inventoryEpoch: epoch,
  uses: z.array(key.extend({ epoch })),
  evidence: z.array(key.extend({ contentHash: hash })),
  active: z.array(key.extend({ contentHash: hash, isUsed: z.boolean() })),
  retired: z.array(z.strictObject({ clientId: id, batchId: id, contentHash: hash })),
});

try {
  if (process.argv.length !== 3 || process.argv[2] !== "--dry-run") throw new Error();
  const data = schema.parse(JSON.parse(readFileSync(0, "utf8")));
  const lookup = new Map();
  const index = row => JSON.stringify([row.batchId, row.draftId]);
  for (const rows of [data.uses, data.evidence, data.active, data.retired]) {
    if (rows.some(row => row.clientId !== data.clientId)) throw new Error();
  }
  if (data.active.some(row => row.batchId !== data.activeBatchId)) throw new Error();
  for (const row of [...data.evidence, ...data.active]) {
    const k = index(row);
    if (lookup.has(k) && lookup.get(k) !== row.contentHash) throw new Error();
    lookup.set(k, row.contentHash);
  }
  const consumed = new Set(data.retired.map(row => row.contentHash));
  const missing = new Set();
  let unresolved = 0, beforeReset = 0;
  for (const row of data.uses) {
    if (row.epoch > data.inventoryEpoch) throw new Error();
    if (row.epoch < data.inventoryEpoch) { beforeReset++; continue; }
    const digest = lookup.get(index(row));
    if (!digest) { unresolved++; continue; }
    consumed.add(digest);
    if (row.batchId !== data.activeBatchId) missing.add(JSON.stringify([row.batchId, digest]));
  }
  for (const row of data.retired) missing.delete(JSON.stringify([row.batchId, row.contentHash]));
  const activeFlags = data.active.filter(row => !row.isUsed && consumed.has(row.contentHash)).length;
  console.log(JSON.stringify({ dryRun: true, beforeReset, unresolved, retiredHashes: missing.size, activeFlags }));
} catch {
  console.error("Blocked. Expected --dry-run and a consistent single-client JSON snapshot on stdin.");
  process.exitCode = 1;
}
