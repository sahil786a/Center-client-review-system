import type { RequestHandler } from "express";
import { ApiError } from "../../shared/errors/api-error.js";
import { Client } from "../clients/model.js";
import { idParam, validate } from "../clients/validation.js";

export function clientScope(id: string) {
  return { _id: id, deletedAt: null, status: { $ne: "ARCHIVED" as const } };
}

export const requireImportClient: RequestHandler = async (req, res, next) => {
  const id = validate(idParam, req.params.id);
  const client = await Client.findOne(clientScope(id)).select("_id activeImportBatchId");
  if (!client) throw new ApiError(404, "CLIENT_NOT_FOUND", "Client not found");
  res.locals.importClient = client;
  next();
};
