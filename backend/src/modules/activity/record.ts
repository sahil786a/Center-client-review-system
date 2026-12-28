import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import type { ClientSession, Types } from "mongoose";
import { z } from "zod";
import { ApiError } from "../../shared/errors/api-error.js";
import { Activity, type actions, type fields } from "./model.js";

export type Actor = { actorId: string; requestId: string; key?: string };
type Metadata = {
  fields?: (typeof fields)[number][];
  batchId?: Types.ObjectId;
  categoryRef?: Types.ObjectId;
  resetEventId?: Types.ObjectId;
};

export function actor(req: Request, res: Response): Actor {
  const key = req.get("Idempotency-Key");
  if (key !== undefined && !z.uuid().safeParse(key).success) {
    throw new ApiError(400, "INVALID_KEY", "Idempotency-Key must be a UUID");
  }
  return { actorId: res.locals.admin.id, requestId: String(req.id), ...(key && { key: key.toLowerCase() }) };
}

export async function record(session: ClientSession, clientId: Types.ObjectId, by: Actor,
  action: (typeof actions)[number], metadata: Metadata = {}) {
  // A retried creation has no stable client ID until its transaction commits.
  const scope = action === "CLIENT_CREATED" ? "create" : clientId.toString();
  const retryKey = createHash("sha256").update(scope + ":" + (by.key ?? by.requestId)).digest("hex");
  try {
    await Activity.create([{ clientId, action, actorType: "SUPER_ADMIN", actorId: by.actorId,
      requestId: by.requestId, retryKey, metadata }], { session });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === 11000) {
      throw new ApiError(409, "DUPLICATE_OPERATION", "Operation already recorded");
    }
    throw error;
  }
}
