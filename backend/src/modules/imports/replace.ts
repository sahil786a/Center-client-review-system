import { record, type Actor } from "../activity/record.js";
import { syncAlert } from "../notifications/service.js";
import type { Inventory } from "./validation.js";
import mongoose from "mongoose";
import { ApiError } from "../../shared/errors/api-error.js";
import { Client } from "../clients/model.js";
import { clientScope } from "./client.js";
import type { Target } from "./confirmation.js";
import { Category, ImportBatch, ReviewDraft } from "./models.js";

export async function replaceInventory(target: Target, inventory: Inventory, by: Actor) {
  const clientId = target._id;
  const previous = target.activeImportBatchId ?? null;
  const summary = { recordCount: inventory.records.length, categoryCounts: inventory.categoryCounts };
  // Serialize pending-batch creation with archive so a late upload cannot orphan a batch.
  const batch = await mongoose.connection.transaction(async session => {
    const lock = await Client.updateOne(clientScope(clientId.toString()), { $inc: { __v: 1 } },
      { session, timestamps: false });
    if (!lock.matchedCount) throw new ApiError(409, "IMPORT_CONFLICT", "Client changed during import");
    const pendingBatch = new ImportBatch({ clientId, ...summary, outcome: "PENDING" });
    return pendingBatch.save({ session });
  });
  const batchId = batch._id;
  const pending = { _id: batchId, clientId, outcome: "PENDING" as const };
  try {
    await mongoose.connection.transaction(async session => {
      const claimed = await Client.updateOne(
        { ...clientScope(clientId.toString()), activeImportBatchId: previous },
        { $set: { activeImportBatchId: batchId } }, { session },
      );
      if (claimed.modifiedCount !== 1) {
        throw new ApiError(409, "IMPORT_CONFLICT", "Client or inventory changed during import");
      }
      await Category.insertMany(inventory.categories.map(row => ({ ...row, clientId, batchId })), { session });
      // Preserve consumption even if an intermediate upload omitted the prompt.
      const used = new Set<string>();
      if (previous) {
        const retiring = await ReviewDraft.distinct("contentHash",
          { clientId, batchId: previous, isUsed: true }).session(session);
        for (const hash of retiring) used.add(hash);
        const incoming = inventory.records.map(row => row.contentHash);
        const historical = await ImportBatch.aggregate<{ _id: string }>([
          { $match: { clientId, retiredUsedHashes: { $in: incoming } } },
          { $unwind: "$retiredUsedHashes" },
          { $match: { retiredUsedHashes: { $in: incoming } } },
          { $group: { _id: "$retiredUsedHashes" } },
        ]).session(session);
        for (const row of historical) used.add(row._id);
        if (retiring.length) {
          const saved = await ImportBatch.updateOne({ clientId, _id: previous },
            { $set: { retiredUsedHashes: retiring } }, { session, timestamps: false });
          if (!saved.matchedCount) throw new Error("Previous import batch unavailable");
        }
      }
      await ReviewDraft.insertMany(inventory.records.map(row => ({
        ...row, clientId, batchId, isUsed: row.isUsed || used.has(row.contentHash),
      })), { session });
      if (previous) {
        const old = { clientId, batchId: previous };
        await ReviewDraft.deleteMany(old, { session });
        await Category.deleteMany(old, { session });
      }
      await syncAlert(clientId, session);
      await record(session, clientId, by, previous ? "INVENTORY_REPLACED" : "INVENTORY_IMPORTED", { batchId });
      const result = await ImportBatch.updateOne(pending,
        { $set: { outcome: "SUCCEEDED", completedAt: new Date() } }, { session });
      if (result.modifiedCount !== 1) throw new Error("Import batch unavailable");
    }, { writeConcern: { w: "majority" } });
  } catch (error) {
    // Guard against overwriting a successful outcome after an ambiguous commit.
    const outcome = error instanceof ApiError && error.status === 409 ? "CONFLICT" : "FAILED";
    await ImportBatch.updateOne(pending, { $set: { outcome, completedAt: new Date() } });
    throw error;
  }
  return { batchId, ...summary, outcome: "SUCCEEDED" };
}
