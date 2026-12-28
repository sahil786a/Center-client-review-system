import { actor } from "../activity/record.js";
import { Router } from "express";
import { ApiError } from "../../shared/errors/api-error.js";
import { requireImportClient } from "./client.js";
import { confirmReplacement, previewDigest, type Target } from "./confirmation.js";
import { replaceInventory } from "./replace.js";
import { receiveImport } from "./upload.js";
import { validateImport } from "./validation.js";

export function importRoutes(secret: string) {
  const router = Router({ mergeParams: true });

  router.post("/preview", requireImportClient, receiveImport, (req, res) => {
    const data = req.file!.buffer;
    const { preview } = validateImport(data);
    const digest = preview.valid ? previewDigest(secret, res.locals.importClient, data) : null;
    res.json({ ...preview, previewDigest: digest });
  });

  router.post("/replace", requireImportClient, receiveImport, async (req, res) => {
    const target: Target = res.locals.importClient;
    const data = req.file!.buffer;
    confirmReplacement(req.get("X-Import-Confirmation"), req.get("X-Preview-Digest"),
      previewDigest(secret, target, data));
    const { inventory, preview } = validateImport(data);
    if (!preview.valid) throw new ApiError(422, "INVALID_IMPORT", "Correct the import and preview it again");
    res.json(await replaceInventory(target, inventory, actor(req, res)));
  });

  return router;
}
