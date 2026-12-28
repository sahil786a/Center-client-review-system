import { enquirySummary } from "../enquiries/service.js";
import mongoose, { type ClientSession, type PipelineStage } from "mongoose";
import { Activity, type actions } from "../activity/model.js";
import { Client, type ClientRecord } from "../clients/model.js";
import { Category, ReviewDraft } from "../imports/models.js";
import { groupDrafts, inventoryTotals } from "../inventory/service.js";
import { Notification } from "../notifications/model.js";
import { notificationSummary, profileWarning } from "../notifications/service.js";

type Identity = Pick<ClientRecord, "_id" | "clientId" | "businessName" | "status">;
type Stock = Identity & Pick<ClientRecord, "activeImportBatchId" | "deletedAt"> & {
  categories: Parameters<typeof inventoryTotals>[1];
  counts: Parameters<typeof inventoryTotals>[2];
};
const snapshot = { readConcern: { level: "snapshot" as const } };
const identity = ({ _id, clientId, businessName, status }: Identity) => ({ id: _id, clientId, businessName, status });
const pagination = (page: number, limit: number, total: number) =>
  ({ page, limit, total, pages: Math.ceil(total / limit) });

// Both joins use the clientId/batchId index prefix. A missing pointer cannot match a draft.
function lookup(from: string, as: string, stage: PipelineStage.Group | PipelineStage.Project): PipelineStage.Lookup {
  return { $lookup: {
    from, as, localField: "_id", foreignField: "clientId",
    let: { batch: { $ifNull: ["$activeImportBatchId", false] } },
    pipeline: [{ $match: { $expr: { $eq: ["$batchId", "$$batch"] } } }, stage],
  } };
}

async function stock(session: ClientSession, activeOnly = false) {
  const rows = await Client.aggregate<Stock>([
    { $match: { deletedAt: null, status: activeOnly ? "ACTIVE" : { $in: ["ACTIVE", "INACTIVE"] } } },
    { $project: { clientId: 1, businessName: 1, status: 1, activeImportBatchId: 1 } },
    lookup(Category.collection.name, "categories", { $project: {
      _id: 0, categoryId: 1, enabled: { $ifNull: ["$enabled", true] },
    } }),
    lookup(ReviewDraft.collection.name, "counts", groupDrafts),
  ]).session(session);
  return rows.map(row => {
    const { total, used, available } = inventoryTotals(row.status, row.categories, row.counts);
    const { inventoryState, inventoryWarning } = profileWarning(row, available);
    return { ...identity(row), total, used, available, unavailable: total - used - available,
      inventoryState, inventoryWarning };
  });
}

export function summary() {
  return mongoose.connection.transaction(async session => {
    const rows = await stock(session);
    const archived = await Client.countDocuments({ status: "ARCHIVED" }).session(session);
    const { unread, critical } = await notificationSummary({ status: "ACTIVE" }, session);
    const clients = { total: rows.length, active: 0, inactive: 0, archived };
    const inventory = { total: 0, used: 0, available: 0, unavailable: 0 };
    const inventoryClients = { normal: 0, low: 0, exhausted: 0, notImported: 0 };
    for (const row of rows) {
      inventory.total += row.total;
      inventory.used += row.used;
      inventory.available += row.available;
      inventory.unavailable += row.unavailable;
      if (row.status === "INACTIVE") {
        clients.inactive++;
        continue;
      }
      clients.active++;
      switch (row.inventoryState) {
        case "NORMAL": inventoryClients.normal++; break;
        case "LOW": inventoryClients.low++; break;
        case "EXHAUSTED": inventoryClients.exhausted++; break;
        case "NOT_IMPORTED": inventoryClients.notImported++; break;
      }
    }
    const enquiries = await enquirySummary(session);
    return { clients, inventory, inventoryClients, enquiries, notifications: { unread, critical } };
  }, snapshot);
}

export function inventoryAlerts(page: number, limit: number) {
  return mongoose.connection.transaction(async session => {
    const rows = (await stock(session, true)).filter(row => row.inventoryState !== "NORMAL");
    const rank = (state: string) => state === "EXHAUSTED" ? 0 : state === "LOW" ? 1 : 2;
    rows.sort((a, b) => rank(a.inventoryState) - rank(b.inventoryState)
      || a.available - b.available || a.clientId.localeCompare(b.clientId));
    const selected = rows.slice((page - 1) * limit, page * limit);
    const refs = selected.length ? await Notification.find({
      status: "ACTIVE", clientId: { $in: selected.map(row => row.id) },
    }).select("_id clientId type").session(session).lean() : [];
    const byClient = new Map(refs.map(ref => [String(ref.clientId), ref]));
    const alerts = selected.map(({ inventoryWarning, ...row }) => {
      const ref = byClient.get(String(row.id));
      return { ...row, severity: inventoryWarning?.severity ?? null,
        notificationId: ref && ref.type === inventoryWarning?.type ? ref._id : null };
    });
    return { alerts, pagination: pagination(page, limit, rows.length) };
  }, snapshot);
}

export async function recentActivity(page: number, limit: number, action?: (typeof actions)[number]) {
  const filter = action ? { action } : {};
  const count = Activity.countDocuments(filter);
  // MongoDB otherwise scans every activity document for an empty filter.
  if (!action) count.hint({ _id: 1 });
  const [rows, total] = await Promise.all([
    Activity.find(filter).select("clientId action createdAt metadata.fields")
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit)
      .populate<{ clientId: Identity | null }>("clientId", "clientId businessName status"),
    count,
  ]);
  const activities = rows.map(({ _id, clientId, action, createdAt, metadata }) => ({
    id: _id, client: clientId ? identity(clientId) : null, action, createdAt,
    metadata: { fields: metadata?.fields ?? [] },
  }));
  return { activities, pagination: pagination(page, limit, total) };
}
