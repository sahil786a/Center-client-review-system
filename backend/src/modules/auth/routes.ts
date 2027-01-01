import { sharedLimit } from "../../middleware/shared-limit.js";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { AuthConfig } from "../../config/env.js";
import { authenticate, csrf, requireAdmin } from "../../middleware/auth.js";
import { ApiError } from "../../shared/errors/api-error.js";
import { ADMIN_ID, Admin, Session } from "./models.js";
import { lifetime, tokens, unauthorized } from "./tokens.js";
import { credentials } from "./validation.js";

const invalidBody = () => new ApiError(400, "INVALID_BODY", "Invalid request body");
const emptyBody: RequestHandler = (req, _res, next) => {
  if (!z.strictObject({}).optional().safeParse(req.body).success) throw invalidBody();
  next();
};

export function authRoutes(config: AuthConfig) {
  const router = Router();
  const protect = csrf(config.CORS_ORIGIN);
  const cookies = tokens(config);
  const limit = rateLimit({
    ...sharedLimit(config, "auth"),
    windowMs: 15 * 60000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false,
    handler: (_req, _res, next) => next(new ApiError(429, "RATE_LIMITED", "Try again later")),
  });
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.post("/login", protect, limit, async (req, res) => {
    const input = credentials.safeParse(req.body);
    if (!input.success) throw invalidBody();
    const { email, password } = input.data;
    // Always verify against the singleton, even when the submitted email differs.
    const admin = await Admin.findById(ADMIN_ID).select("+passwordHash");
    const valid = admin && await bcrypt.compare(password, admin.passwordHash);
    if (!valid || admin.email !== email || admin.role !== "SUPER_ADMIN") {
      throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password");
    }
    const sid = randomUUID();
    const exp = Math.floor(Date.now() / 1000) + lifetime;
    const pair = cookies.issue(sid, exp);
    await Session.create({ _id: sid, adminId: ADMIN_ID, refreshHash: pair.hash,
      expiresAt: new Date(exp * 1000) });
    pair.send(res);
  });

  router.post("/refresh", protect, emptyBody, async (req, res) => {
    const { sid, sub, hash, exp } = cookies.read(req, "refresh");
    const pair = cookies.issue(sid, exp);
    const session = { _id: sid, adminId: sub };
    const result = await Session.updateOne(
      { ...session, refreshHash: hash, expiresAt: { $gt: new Date() } },
      { $set: { refreshHash: pair.hash } },
    );
    if (result.modifiedCount !== 1) {
      // A valid signed token that lost the rotation race revokes the entire session.
      await Session.deleteOne(session);
      cookies.clear(res);
      throw unauthorized();
    }
    pair.send(res);
  });

  router.post("/logout", protect, emptyBody, async (req, res) => {
    cookies.clear(res);
    const { sid, sub } = cookies.read(req, "refresh");
    await Session.deleteOne({ _id: sid, adminId: sub });
    res.status(204).end();
  });

  router.get("/me", authenticate(config), requireAdmin, (_req, res) => {
    res.json({ admin: res.locals.admin });
  });
  return router;
}
