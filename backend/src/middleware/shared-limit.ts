import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { ipKeyGenerator, type Store } from "express-rate-limit";
import type { Request } from "express";
import mongoose from "mongoose";
import type { AuthConfig } from "../config/env.js";

interface Counter { _id: string; hits: number; expiresAt: Date }
const counters = () => mongoose.connection.db!.collection<Counter>("ccrs_rate_limits");

export function ensureLimitIndex() {
  return counters().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}

export function sharedLimit(config: AuthConfig, scope: string) {
  if (!config.vercel) return {};
  let windowMs: number;
  const store: Store = {
    init(options) { windowMs = options.windowMs; },
    async increment(key) {
      const expired = { $lte: [{ $ifNull: ["$expiresAt", new Date(0)] }, "$$NOW"] };
      const row = await counters().findOneAndUpdate({ _id: key }, [{ $set: {
        hits: { $cond: [expired, 1, { $add: ["$hits", 1] }] },
        expiresAt: { $cond: [expired, { $add: ["$$NOW", windowMs] }, "$expiresAt"] },
      } }], { upsert: true, returnDocument: "after" });
      if (!row) throw new Error("Counter unavailable");
      return { totalHits: row.hits, resetTime: row.expiresAt };
    },
    async decrement(key) { await counters().updateOne({ _id: key, hits: { $gt: 0 } }, { $inc: { hits: -1 } }); },
    async resetKey(key) { await counters().deleteOne({ _id: key }); },
  };
  return {
    store,
    keyGenerator(req: Request) {
      const ip = req.get("x-vercel-forwarded-for");
      if (!ip || !isIP(ip)) throw new Error("Missing platform address");
      return createHmac("sha256", config.JWT_SECRET).update(scope + ":" + ipKeyGenerator(ip)).digest("hex");
    },
  };
}
