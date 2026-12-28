import type { ClientSession, Types } from "mongoose";
import { Client, type ClientRecord } from "../clients/model.js";
import { Category, ReviewDraft } from "../imports/models.js";
import { inventoryState } from "../inventory/state.js";
import { Notification } from "./model.js";

type Target = Pick<ClientRecord, "_id" | "status" | "activeImportBatchId" | "deletedAt">;

async function availability(client: Target, session: ClientSession | null) {
  if (client.status !== "ACTIVE" || client.deletedAt || !client.activeImportBatchId) return null;
  const scope = { clientId: client._id, batchId: client.activeImportBatchId };
  const enabled = await Category.find({ ...scope, enabled: { $ne: false } })
    .select("categoryId -_id").session(session).lean();
  if (!enabled.length) return 0;
  return ReviewDraft.countDocuments({
    ...scope, category: { $in: enabled.map(row => row.categoryId) }, isUsed: false,
  }).session(session);
}

function warning(count: number) {
  if (inventoryState(count) === "NORMAL") return null;
  return count === 0
    ? { type: "INVENTORY_EXHAUSTED", severity: "CRITICAL", availableCount: 0,
        message: "No feedback prompts are available." } as const
    : { type: "INVENTORY_LOW", severity: "WARNING", availableCount: count,
        message: "Available feedback prompts: " + count } as const;
}

// Mutations already hold the client write lock. Background repairs acquire it
// only for a discrepancy, so a concurrent inventory change forces a retry.
export async function syncAlert(clientId: Types.ObjectId, session: ClientSession, repair = false) {
  const client = await Client.findById(clientId).select("status deletedAt activeImportBatchId").session(session);
  if (!client) return;
  const count = await availability(client, session);
  const next = count === null ? null : warning(count);
  const active = { clientId, status: "ACTIVE" as const };
  const existing = await Notification.findOne(active).session(session);
  if (!existing && !next) return;
  if (next && existing?.type === next.type && existing.availableCount === next.availableCount) return;

  if (repair) {
    await Client.updateOne({ _id: clientId }, { $inc: { __v: 1 } }, { session, timestamps: false });
  }
  if (!next) {
    await Notification.updateOne(active, { $set: {
      status: "RESOLVED", resolvedAt: new Date(),
    } }, { session });
  } else if (!existing) {
    await Notification.create([{ clientId, ...next }], { session });
  } else {
    const escalation = existing.severity === "WARNING" && next.severity === "CRITICAL";
    await Notification.updateOne(active, { $set: { ...next, ...(escalation && { readAt: null }) } }, { session });
  }
}

export function profileWarning(client: Target, count: number) {
  if (client.status !== "ACTIVE") return { inventoryState: "SUPPRESSED", inventoryWarning: null };
  if (!client.activeImportBatchId) return { inventoryState: "NOT_IMPORTED", inventoryWarning: null };
  return { inventoryState: inventoryState(count), inventoryWarning: warning(count) };
}

export async function notificationSummary(filter: Record<string, unknown>, session: ClientSession | null = null) {
  const [summary] = await Notification.aggregate([
    { $match: filter },
    { $group: {
      _id: null,
      total: { $sum: 1 },
      active: { $sum: { $cond: [{ $eq: ["$status", "ACTIVE"] }, 1, 0] } },
      resolved: { $sum: { $cond: [{ $eq: ["$status", "RESOLVED"] }, 1, 0] } },
      unread: { $sum: { $cond: [{ $eq: ["$readAt", null] }, 1, 0] } },
      critical: { $sum: { $cond: [{ $eq: ["$severity", "CRITICAL"] }, 1, 0] } },
    } },
    { $project: { _id: 0 } },
  ]).session(session);
  return summary ?? { total: 0, active: 0, resolved: 0, unread: 0, critical: 0 };
}
