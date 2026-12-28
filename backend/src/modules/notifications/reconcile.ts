import mongoose, { type Types } from "mongoose";
import { logger } from "../../config/logger.js";
import { Client } from "../clients/model.js";
import { Notification } from "./model.js";
import { syncAlert } from "./service.js";

const pageSize = 25;

export function startReconciliation() {
  let clientCursor: Types.ObjectId | undefined;
  let alertCursor: Types.ObjectId | undefined;
  let running: Promise<void> | undefined;
  let stopped = false;

  async function page() {
    const clients = await Client.find({
      status: "ACTIVE", activeImportBatchId: { $type: "objectId" },
      ...(clientCursor && { _id: { $gt: clientCursor } }),
    }).select("_id").sort({ _id: 1 }).limit(pageSize).lean();
    const alerts = await Notification.find({
      status: "ACTIVE", ...(alertCursor && { clientId: { $gt: alertCursor } }),
    }).select("clientId -_id").sort({ clientId: 1 }).limit(pageSize).lean();
    clientCursor = clients.length === pageSize ? clients.at(-1)?._id : undefined;
    alertCursor = alerts.length === pageSize ? alerts.at(-1)?.clientId : undefined;

    const ids = new Map([...clients.map(c => c._id), ...alerts.map(a => a.clientId)]
      .map(id => [id.toString(), id]));
    for (const id of ids.values()) {
      if (stopped) return;
      try {
        await mongoose.connection.transaction(session => syncAlert(id, session, true),
          { readConcern: { level: "snapshot" } });
      } catch {
        logger.warn("Inventory notification reconciliation failed for a client");
      }
    }
  }

  function tick() {
    if (stopped || running) return;
    running = page().catch(() => { logger.warn("Inventory notification scan failed"); })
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
