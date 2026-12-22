import type { RequestHandler } from "express";
import type { AuthConfig } from "../config/env.js";
import { ADMIN_ID, Admin, Session } from "../modules/auth/models.js";
import { tokens, unauthorized } from "../modules/auth/tokens.js";
import { ApiError } from "../shared/errors/api-error.js";

const forbidden = () => new ApiError(403, "FORBIDDEN", "Request forbidden");

export function csrf(origin: string): RequestHandler {
  return (req, _res, next) => {
    if (req.get("Origin") !== origin || req.get("X-CSRF-Protection") !== "1") {
      throw forbidden();
    }
    next();
  };
}

export function authenticate(config: AuthConfig): RequestHandler {
  return async (req, res, next) => {
    const { sid, sub } = tokens(config).read(req, "access");
    const active = await Session.exists({ _id: sid, adminId: sub, expiresAt: { $gt: new Date() } });
    if (!active) throw unauthorized();
    const admin = await Admin.findById(sub);
    if (!admin) throw unauthorized();
    res.locals.admin = { id: admin._id, email: admin.email, role: admin.role };
    next();
  };
}

export const requireAdmin: RequestHandler = (_req, res, next) => {
  const admin = res.locals.admin;
  if (admin?.id !== ADMIN_ID || admin.role !== "SUPER_ADMIN") throw forbidden();
  next();
};
