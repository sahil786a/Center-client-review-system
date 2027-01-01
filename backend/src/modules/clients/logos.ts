import { pipeline } from "node:stream/promises";
import mongoose from "mongoose";
import { record, type Actor } from "../activity/record.js";
import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import { logger } from "../../config/logger.js";
import { logoKey, type LogoStorage } from "../../providers/storage/logos.js";
import { ApiError } from "../../shared/errors/api-error.js";
import { Client } from "./model.js";
import { sanitizePng } from "./png.js";
import { idParam, validate } from "./validation.js";

export const logoPrefix = "/api/v1/assets/logos/";
const missing = () => new ApiError(404, "LOGO_NOT_FOUND", "Logo not found");

export function serveLogo(storage: LogoStorage): RequestHandler {
  return async (req, res) => {
    const { key } = req.params;
    if (typeof key !== "string" || !logoKey.test(key) ||
        !await Client.exists({ logoUrl: logoPrefix + key, deletedAt: null, status: { $ne: "ARCHIVED" } })) {
      throw missing();
    }
    try {
      if (storage.openRead) {
        const stream = await storage.openRead(key);
        res.set("Cross-Origin-Resource-Policy", "cross-origin").type("png");
        await pipeline(stream, res);
        return;
      }
      const data = await storage.get(key);
      res.set("Cross-Origin-Resource-Policy", "cross-origin").type("png").send(data);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") throw missing();
      throw error;
    }
  };
}

export async function discard(storage: LogoStorage, url: string) {
  const key = url.slice(logoPrefix.length);
  if (!url.startsWith(logoPrefix) || !logoKey.test(key)) return;
  try {
    if (!await Client.exists({ logoUrl: url })) await storage.remove(key);
  } catch {
    logger.warn({ key }, "Logo cleanup failed");
  }
}

export async function changeLogo(storage: LogoStorage, id: unknown, by: Actor, file?: Express.Multer.File) {
  const filter = { _id: validate(idParam, id), deletedAt: null, status: { $ne: "ARCHIVED" as const } };
  const current = await Client.findOne(filter);
  if (!current) throw new ApiError(404, "CLIENT_NOT_FOUND", "Client not found");
  if (!file && !current.logoUrl) return current;
  let logoUrl: string | null = null;
  if (file) {
    const key = randomUUID() + ".png";
    await storage.put(key, sanitizePng(file.buffer));
    logoUrl = logoPrefix + key;
  }
  // Compare the previous URL so concurrent replacements cannot overwrite each other.
  let updated;
  try {
    updated = await mongoose.connection.transaction(async session => {
      const client = await Client.findOneAndUpdate(
        { ...filter, logoUrl: current.logoUrl ?? null },
        { $set: { logoUrl } },
        { returnDocument: "after", runValidators: true, session },
      );
      if (!client) throw new ApiError(409, "LOGO_CONFLICT", "Client changed during logo update");
      const action = !file ? "LOGO_REMOVED" : current.logoUrl ? "LOGO_REPLACED" : "LOGO_UPLOADED";
      await record(session, client._id, by, action);
      return client;
    });
  } catch (error) {
    if (logoUrl) await discard(storage, logoUrl);
    throw error;
  }
  if (current.logoUrl) await discard(storage, current.logoUrl);
  return updated;
}
