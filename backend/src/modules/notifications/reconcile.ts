import mongoose, { type Types } from "mongoose";
import { logger } from "../../config/logger.js";
import { Client } from "../clients/model.js";
import { Notification } from "./model.js";
import { syncAlert } from "./service.js";

const pageSize = 25;

interface Cursor { clientCursor?: Types.ObjectId | undefined; alertCursor?: Types.ObjectId | undefined }

async function page(cursor: Cursor, stopped: () => boolean) {
  const { clientCursor, alertCursor } = cursor;
  const clients = await Client.find({
    status: "ACTIVE", activeImportBatchId: { $type: "objectId" },
    ...(clientCursor && { _id: { $gt: clientCursor } }),
  }).select("_id").sort({ _id: 1 }).limit(pageSize).lean();
  const alerts = await Notification.find({
    status: "ACTIVE", ...(alertCursor && { clientId: { $gt: alertCursor } }),
  }).select("clientId -_id").sort({ clientId: 1 }).limit(pageSize).lean();
  cursor.clientCursor = clients.length === pageSize ? clients.at(-1)?._id : undefined;
  cursor.alertCursor = alerts.length === pageSize ? alerts.at(-1)?.clientId : undefined;

  const ids = new Map([...clients.map(c => c._id), ...alerts.map(a => a.clientId)]
    .map(id => [id.toString(), id]));
  for (const id of ids.values()) {
    if (stopped()) return;
    try {
      await mongoose.connection.transaction(session => syncAlert(id, session, true),
        { readConcern: { level: "snapshot" } });
    } catch {
      logger.warn("Inventory notification reconciliation failed for a client");
    }
  }
}

export function startReconciliation() {
  const cursor: Cursor = {};
  let running: Promise<void> | undefined;
  let stopped = false;

  function tick() {
    if (stopped || running) return;
    running = page(cursor, () => stopped).catch(() => { logger.warn("Inventory notification scan failed"); })
      .finally(() => { running = undefined; });
  }
  tick();
  const timer = setInterval(tick, 60_000);
  timer.unref();
  return async () => {
    stopped = true;
    clearInterval(timer);
    await running;
  };
}

// Persist progress across cold starts. An expired lease can be reclaimed after a timeout.
export async function scheduledReconciliation() {
  const jobs = mongoose.connection.db!.collection<Cursor & { _id: string; lease: Date }>("ccrs_jobs");
  const job = { _id: "inventory" };
  await jobs.updateOne(job, { $setOnInsert: { lease: new Date(0) } }, { upsert: true });
  const lease = new Date(Date.now() + 130_000);
  const cursor = await jobs.findOneAndUpdate({ ...job, lease: { $lte: new Date() } },
    { $set: { lease } }, { returnDocument: "after" });
  if (!cursor) return;
  await page(cursor, () => false);
  await jobs.updateOne({ ...job, lease }, { $set: {
    lease: new Date(0), clientCursor: cursor.clientCursor, alertCursor: cursor.alertCursor,
  } });
}
