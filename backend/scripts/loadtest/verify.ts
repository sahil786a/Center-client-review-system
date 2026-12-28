import { requireSafe } from "./guards.js";
import { type Tenant, verifiedDb } from "./fixtures.js";
import type { Api } from "./traffic.js";

export async function verify(api: Api, tenants: Tenant[], writes: Map<string, number>) {
  const db = verifiedDb();
  const rows = await db.collection("review_drafts").aggregate([
    { $group: { _id: { tenant: "$clientId", batch: "$batchId", category: "$category" },
      total: { $sum: 1 }, used: { $sum: { $cond: ["$isUsed", 1, 0] } } } },
  ]).toArray();
  const clients = await db.collection("clients").find({}, { projection: { activeImportBatchId: 1 } }).toArray();
  const alerts = await db.collection("notifications").find({ status: "ACTIVE" }).toArray();
  const events = await db.collection("prompt_events").find({ action: "USED" }).toArray();
  const seen = new Set<string>();
  for (const event of events) {
    const t = tenants.find(t => t.id === String(event.clientId));
    const key = [event.clientId, event.batchId, event.epoch, event.draftId].join(":");
    requireSafe(t && String(event.batchId) === t.batch && event.draftId.startsWith(t.ref + "-") &&
      !seen.has(key), "Duplicate or mis-scoped usage");
    seen.add(key);
  }
  const total = rows.reduce((n, row) => n + row.total, 0);
  const used = rows.reduce((n, row) => n + row.used, 0);
  requireSafe(clients.length === tenants.length && rows.length === tenants.length &&
    total === tenants.length * 1000, "Dataset size mismatch");
  let low = 0;
  for (const t of tenants) {
    const client = clients.find(c => String(c._id) === t.id);
    const row = rows.find(r => String(r._id.tenant) === t.id);
    const expected = writes.get(t.id) ?? 0;
    requireSafe(client && String(client.activeImportBatchId) === t.batch &&
      row && String(row._id.batch) === t.batch && row._id.category === t.category &&
      row.total === 1000 && row.used === t.importedUsed + expected &&
      events.filter(e => String(e.clientId) === t.id).length === expected, "Current inventory mismatch");
    const available = row.total - row.used;
    const notes = alerts.filter(n => String(n.clientId) === t.id);
    if (available <= 100) low++;
    requireSafe(notes.length === Number(available <= 100) &&
      notes.every(n => n.availableCount === available && n.type === "INVENTORY_LOW"), "Alert mismatch");
  }
  const { status, data } = await api("/admin/dashboard/summary");
  requireSafe(status === 200 && data.clients.total === tenants.length && data.clients.active === tenants.length &&
    data.inventory.total === total && data.inventory.used === used && data.inventory.available === total - used &&
    data.inventory.unavailable === 0 && data.inventoryClients.low === low &&
    data.inventoryClients.normal === tenants.length - low && alerts.length === low &&
    data.notifications.unread === low && data.notifications.critical === 0, "Dashboard mismatch");
  console.log(JSON.stringify({ clients: clients.length, total, used, events: events.length, alerts: alerts.length }));
}
