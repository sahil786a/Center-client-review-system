import { record, type Actor } from "../activity/record.js";
import { syncAlert } from "../notifications/service.js";
import { inventoryState } from "./state.js";
import mongoose, { type ClientSession, type Types } from "mongoose";
import { z } from "zod";
import { ApiError } from "../../shared/errors/api-error.js";
import { Client, type ClientRecord } from "../clients/model.js";
import { idParam, validate } from "../clients/validation.js";
import { clientScope } from "../imports/client.js";
import { Category, ImportBatch, languages, ReviewDraft } from "../imports/models.js";
import { PromptEvent } from "./event.js";

const identifier = z.string().trim().min(1);
const filters = z.strictObject({ category: identifier.optional(), language: z.enum(languages).optional() });
const version = z.strictObject({ batchId: idParam, epoch: z.int().nonnegative() });
const selection = filters.extend({ category: identifier, page: z.int().min(1).max(2000).optional() });
const usage = version.extend({ category: identifier, draftId: identifier });
const update = z.strictObject({
  batchId: idParam,
  name: z.string().trim().min(1).max(160).regex(/^[^\p{Cc}\p{Cf}<>]+$/u).optional(),
  enabled: z.boolean().optional(),
}).refine(v => v.name !== undefined || v.enabled !== undefined);
const reset = version.extend({ confirm: z.literal("RESET") });
const stale = () => new ApiError(409, "STALE_INVENTORY", "Reload the current inventory");
const missing = () => new ApiError(404, "CATEGORY_NOT_FOUND", "Category not found");
const snapshot = { readConcern: { level: "snapshot" as const } };
type Scope = { clientId: Types.ObjectId; batchId: Types.ObjectId };

function stats(total: number, used: number, available: number) {
  const state = inventoryState(available);
  return { total, used, available, state };
}

async function current(id: string, session: ClientSession) {
  const client = await Client.findOne(clientScope(id))
    .select("status activeImportBatchId inventoryEpoch").session(session);
  if (!client) throw new ApiError(404, "CLIENT_NOT_FOUND", "Client not found");
  return client;
}

// Take a write lock on the same client document as import activation and status changes.
// Retries re-read the active batch and reject requests from an earlier reset epoch.
async function lock(id: string, expected: { batchId: string; epoch?: number },
  session: ClientSession, operation: "update" | "use" | "reset"): Promise<Scope> {
  const client = await Client.findOneAndUpdate(clientScope(id),
    { $inc: operation === "reset" ? { inventoryEpoch: 1 } : { __v: 1 } },
    { session, returnDocument: "before", timestamps: false });
  if (!client) throw new ApiError(404, "CLIENT_NOT_FOUND", "Client not found");
  const batchId = client.activeImportBatchId;
  if (!batchId || !batchId.equals(expected.batchId) ||
      (expected.epoch !== undefined && expected.epoch !== client.inventoryEpoch)) throw stale();
  if (operation === "use" && client.status !== "ACTIVE") throw stale();
  return { clientId: client._id, batchId };
}

export function inventory(clientId: string, query: unknown = {}) {
  const id = validate(idParam, clientId);
  const options = validate(filters, query);
  return mongoose.connection.transaction(async session => {
    return inventorySnapshot(await current(id, session), session, options);
  }, snapshot);
}

export async function inventorySnapshot(client: ClientRecord, session: ClientSession,
  { category, language }: z.output<typeof filters> = {}) {
  const batchId = client.activeImportBatchId ?? null;
  const versionInfo = { batchId, epoch: client.inventoryEpoch };
  if (!batchId) return { ...versionInfo, ...stats(0, 0, 0), categories: [] };
  const scope = { clientId: client._id, batchId };
  const rows = await Category.find({ ...scope, ...(category && { categoryId: category }) })
    .sort({ categoryId: 1 }).session(session);
  if (category && !rows.length) throw missing();
  const grouped = await ReviewDraft.aggregate<{ _id: string; total: number; used: number }>([
    { $match: { ...scope, ...(category && { category }), ...(language && { language }) } },
    groupDrafts,
  ]).session(session);
  return { ...versionInfo, ...inventoryTotals(client.status, rows, grouped) };
}

export const groupDrafts = { $group: { _id: "$category", total: { $sum: 1 }, used: { $sum: { $cond: ["$isUsed", 1, 0] } } } };

export function inventoryTotals(status: ClientRecord["status"],
  rows: { categoryId: string; name?: string; enabled: boolean }[],
  grouped: { _id: string; total: number; used: number }[]) {
  const counts = new Map(grouped.map(row => [row._id, row]));
  let total = 0, used = 0, available = 0;
  const categories = rows.map(({ categoryId, name, enabled }) => {
    const count = counts.get(categoryId) ?? { total: 0, used: 0 };
    const free = enabled && status === "ACTIVE" ? count.total - count.used : 0;
    total += count.total;
    used += count.used;
    available += free;
    return { categoryId, name, enabled, ...stats(count.total, count.used, free) };
  });
  return { ...stats(total, used, available), categories };
}

export function updateCategory(clientId: unknown, key: unknown, body: unknown, by: Actor) {
  const id = validate(idParam, clientId);
  const categoryId = validate(identifier, key);
  const { batchId, ...changes } = validate(update, body);
  return mongoose.connection.transaction(async session => {
    const scope = await lock(id, { batchId }, session, "update");
    const row = await Category.findOneAndUpdate({ ...scope, categoryId }, { $set: changes },
      { session, returnDocument: "after", runValidators: true });
    if (!row) throw missing();
    if (changes.enabled !== undefined) await syncAlert(scope.clientId, session);
    const action = changes.enabled === undefined ? "CATEGORY_UPDATED"
      : changes.enabled ? "CATEGORY_ENABLED" : "CATEGORY_DISABLED";
    const keys = ["name", "enabled"] as const;
    await record(session, scope.clientId, by, action, {
      categoryRef: row._id, batchId: scope.batchId, fields: keys.filter(k => k in changes),
    });
    return { batchId, categoryId, name: row.name, enabled: row.enabled };
  }, snapshot);
}

export function selectPrompts(clientId: string, options: z.input<typeof selection>) {
  const id = validate(idParam, clientId);
  const { category, language, page } = validate(selection, options);
  return mongoose.connection.transaction(async session => {
    const client = await current(id, session);
    const batchId = client.activeImportBatchId;
    if (!batchId || client.status !== "ACTIVE") return [];
    const scope = { clientId: client._id, batchId };
    if (!await Category.exists({ ...scope, categoryId: category, enabled: { $ne: false } }).session(session)) return [];
    const rows = await ReviewDraft.aggregate<{ draftId: string; text: string; language: string }>([
      { $match: { ...scope, category, isUsed: false, ...(language && { language }) } },
      // Read one extra row for the public next-page indicator.
      ...(page ? [{ $sort: { draftId: 1 as const } }, { $skip: (page - 1) * 5 }, { $limit: 6 }]
        : [{ $sample: { size: 5 } }]),
      { $project: { _id: 0, draftId: 1, text: 1, language: 1 } },
    ]).session(session);
    return rows.map(row => ({ ...row, category, batchId: batchId.toString(), epoch: client.inventoryEpoch }));
  }, snapshot);
}

export function markPromptUsed(clientId: string, input: z.input<typeof usage>) {
  const id = validate(idParam, clientId);
  const { batchId, epoch, category, draftId } = validate(usage, input);
  return mongoose.connection.transaction(async session => {
    const scope = await lock(id, { batchId, epoch }, session, "use");
    if (!await Category.exists({ ...scope, categoryId: category, enabled: { $ne: false } }).session(session)) throw stale();
    const result = await ReviewDraft.updateOne({ ...scope, category, draftId, isUsed: false },
      { $set: { isUsed: true } }, { session });
    if (result.modifiedCount !== 1) throw stale();
    await PromptEvent.create([{ ...scope, epoch, action: "USED", draftId, category }], { session });
    await syncAlert(scope.clientId, session);
  }, snapshot);
}

export function resetInventory(clientId: unknown, body: unknown, by: Actor) {
  const id = validate(idParam, clientId);
  const { batchId, epoch } = validate(reset, body);
  return mongoose.connection.transaction(async session => {
    const scope = await lock(id, { batchId, epoch }, session, "reset");
    const filter = { ...scope, isUsed: true };
    const used = await ReviewDraft.find(filter).select("draftId -_id").session(session).lean();
    const clearedDraftIds = used.map(row => row.draftId);
    const result = await ReviewDraft.updateMany(filter, { $set: { isUsed: false } }, { session });
    await ImportBatch.updateMany({ clientId: scope.clientId, retiredUsedHashes: { $exists: true } },
      { $unset: { retiredUsedHashes: 1 } }, { session, timestamps: false });
    const event = new PromptEvent({ ...scope, epoch, action: "RESET", clearedDraftIds });
    await event.save({ session });
    await record(session, scope.clientId, by, "INVENTORY_RESET", { batchId: scope.batchId, resetEventId: event._id });
    await syncAlert(scope.clientId, session);
    return { batchId, epoch: epoch + 1, resetCount: result.modifiedCount };
  }, snapshot);
}
