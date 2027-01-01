import mongoose, { model, Schema } from "mongoose";
import { z } from "zod";
import type { LogoStorage } from "../../providers/storage/logos.js";
import { ApiError } from "../../shared/errors/api-error.js";
import { Activity } from "../activity/model.js";
import { record, type Actor } from "../activity/record.js";
import { Category, ImportBatch, ReviewDraft } from "../imports/models.js";
import { PromptEvent } from "../inventory/event.js";
import { Notification } from "../notifications/model.js";
import { syncAlert } from "../notifications/service.js";
import { discard } from "./logos.js";
import { Client } from "./model.js";
import { idParam, validate } from "./validation.js";

export const ClientDeletion = model("ClientDeletion", new Schema({
  _id: { type: Schema.Types.ObjectId, required: true },
  actorId: { type: String, required: true },
  deletedAt: { type: Date, required: true, default: Date.now },
}, { collection: "client_deletions", versionKey: false, strict: "throw" }));

function archived(id: unknown) {
  return { _id: validate(idParam, id), status: "ARCHIVED" as const, deletedAt: { $ne: null } };
}

async function rejectTransition(id: string, session: mongoose.ClientSession): Promise<never> {
  if (!await Client.exists({ _id: id }).session(session)) {
    throw new ApiError(404, "CLIENT_NOT_FOUND", "Client not found");
  }
  throw new ApiError(409, "CLIENT_NOT_ARCHIVED", "Only archived clients support this operation");
}

export async function restoreClient(id: unknown, by: Actor) {
  const filter = archived(id);
  return mongoose.connection.transaction(async session => {
    const client = await Client.findOneAndUpdate(filter, { $set: { status: "INACTIVE", deletedAt: null } },
      { returnDocument: "after", runValidators: true, session });
    if (!client) return rejectTransition(filter._id, session);
    await syncAlert(client._id, session);
    await record(session, client._id, by, "CLIENT_RESTORED");
    return client;
  });
}

const confirmation = z.strictObject({ clientId: z.string().min(1).max(128) });

export async function deletePermanently(id: unknown, body: unknown, by: Actor, storage: LogoStorage) {
  const filter = archived(id);
  const confirm = validate(confirmation, body);
  const logo = await mongoose.connection.transaction(async session => {
    // This conditional write serializes both lifecycle operations on the same document.
    const client = await Client.findOneAndDelete({ ...filter, clientId: confirm.clientId }, { session });
    if (!client) {
      if (!await Client.exists(filter).session(session)) return rejectTransition(filter._id, session);
      throw new ApiError(400, "CONFIRMATION_MISMATCH", "Enter the exact client ID");
    }
    const owned = { clientId: client._id };
    await Category.deleteMany(owned, { session });
    await ReviewDraft.deleteMany(owned, { session });
    await ImportBatch.deleteMany(owned, { session });
    await PromptEvent.deleteMany(owned, { session });
    await Notification.deleteMany(owned, { session });
    // Only this terminal operation may erase the otherwise append-only activity stream.
    await Activity.collection.deleteMany(owned, { session });
    await ClientDeletion.create([{ _id: client._id, actorId: by.actorId }], { session });
    return client.logoUrl;
  }, { writeConcern: { w: "majority" } });
  if (logo) await discard(storage, logo);
}
