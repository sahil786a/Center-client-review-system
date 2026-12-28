import { createHmac, timingSafeEqual } from "node:crypto";
import type { Types } from "mongoose";
import { ApiError } from "../../shared/errors/api-error.js";

export type Target = { _id: Types.ObjectId; activeImportBatchId?: Types.ObjectId | null };

export function previewDigest(secret: string, target: Target, data: Buffer) {
  return createHmac("sha256", secret)
    .update("ccrs-import-v1:" + target._id + ":" + (target.activeImportBatchId ?? "empty") + ":")
    .update(data).digest("hex");
}

export function confirmReplacement(action: string | undefined, digest: string | undefined, expected: string) {
  if (action !== "REPLACE") {
    throw new ApiError(400, "CONFIRMATION_REQUIRED", "Explicit replacement confirmation required");
  }
  if (!digest || !/^[a-f0-9]{64}$/.test(digest) ||
      !timingSafeEqual(Buffer.from(digest), Buffer.from(expected))) {
    throw new ApiError(409, "STALE_PREVIEW", "Preview this file again for the selected client");
  }
}
