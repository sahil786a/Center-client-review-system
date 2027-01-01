import { timingSafeEqual } from "node:crypto";
import express from "express";
import { z } from "zod";
import { createApp } from "../src/app.js";
import { approvedAtlasUri, connectApprovedAtlas } from "../src/config/atlas.js";
import { databaseReady, disconnectDatabase } from "../src/config/database.js";
import { appSchema } from "../src/config/env.js";
import { logger } from "../src/config/logger.js";
import { ensureIndexes } from "../src/indexes.js";
import { ensureLimitIndex } from "../src/middleware/shared-limit.js";
import { scheduledReconciliation } from "../src/modules/notifications/reconcile.js";
import { ensureLogoIndexes, gridLogos } from "../src/providers/storage/gridfs.js";

const deployment = appSchema.and(z.object({
  NODE_ENV: z.literal("production"),
  VERCEL_ENV: z.literal("production"),
  MONGODB_URI: z.string().min(1),
  APPROVED_ATLAS_HOST: z.string().min(1),
  APPROVED_DATABASE: z.literal("ccrs_development"),
  CRON_SECRET: z.string().min(32),
}));

export function serverless(env: NodeJS.ProcessEnv) {
  const entry = express();
  entry.disable("x-powered-by");
  entry.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  const parsed = deployment.safeParse(env);
  if (!parsed.success) {
    entry.use((_req, res) => { res.sendStatus(503); });
    return entry;
  }
  const config = parsed.data;
  try {
    approvedAtlasUri(config.MONGODB_URI, config.APPROVED_ATLAS_HOST);
  } catch {
    entry.use((_req, res) => { res.sendStatus(503); });
    return entry;
  }

  let initialization: Promise<void> | undefined;
  async function initialize() {
    await connectApprovedAtlas(config.MONGODB_URI, config.APPROVED_ATLAS_HOST);
    await Promise.all([ensureIndexes(), ensureLogoIndexes(), ensureLimitIndex()]);
  }
  async function ready() {
    initialization ??= initialize().catch(async () => {
      await disconnectDatabase().catch(() => logger.error("Atlas disconnect failed"));
      initialization = undefined;
      throw new Error("Atlas initialization failed");
    });
    await initialization;
    // The driver monitors and reconnects its pool after transient outages.
    if (!databaseReady()) throw new Error("Atlas disconnected");
  }

  entry.get("/api/internal/reconcile", async (req, res) => {
    const expected = Buffer.from("Bearer " + config.CRON_SECRET);
    const received = Buffer.from(req.get("authorization") ?? "");
    if (req.method !== "GET" || received.length !== expected.length || !timingSafeEqual(received, expected)) {
      res.sendStatus(401);
      return;
    }
    try {
      await ready();
      await scheduledReconciliation();
      res.status(204).end();
    } catch {
      logger.error("Scheduled reconciliation failed");
      res.sendStatus(503);
    }
  });

  entry.use(createApp({ ...config, vercel: true }, gridLogos, ready));
  return entry;
}

export default serverless(process.env);
