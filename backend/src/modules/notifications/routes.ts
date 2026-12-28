import { notificationSummary } from "./service.js";
import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import type { AuthConfig } from "../../config/env.js";
import { authenticate, csrf, requireAdmin } from "../../middleware/auth.js";
import { ApiError } from "../../shared/errors/api-error.js";
import { idParam, listQuery, validate } from "../clients/validation.js";
import { Notification, severities, statuses } from "./model.js";

const filters = z.strictObject({
  clientId: idParam.optional(),
  severity: z.enum(severities).optional(),
  status: z.enum(statuses).optional(),
  readStatus: z.enum(["READ", "UNREAD"]).optional(),
});
const list = filters.extend({ page: listQuery.shape.page, limit: listQuery.shape.limit });
const empty = z.strictObject({});

function match({ clientId, severity, status, readStatus }: z.output<typeof filters>) {
  return {
    ...(clientId && { clientId: new Types.ObjectId(clientId) }),
    ...(severity && { severity }),
    ...(status && { status }),
    ...(readStatus && { readAt: readStatus === "READ" ? { $ne: null } : null }),
  };
}

export function notificationRoutes(config: AuthConfig) {
  const router = Router();
  const protect = csrf(config.CORS_ORIGIN);
  router.use(authenticate(config), requireAdmin);
  router.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });

  router.get("/", async (req, res) => {
    const { page, limit, ...options } = validate(list, req.query);
    const filter = match(options);
    const [rows, total] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Notification.countDocuments(filter),
    ]);
    const notifications = rows.map(({ _id, clientId, type, severity, message, availableCount,
      status, readAt, resolvedAt, createdAt, updatedAt }) => ({
      id: _id, clientId, type, severity, message, availableCount, status, readAt, resolvedAt, createdAt, updatedAt,
    }));
    res.json({ notifications, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  });

  router.get("/summary", async (req, res) => {
    const filter = match(validate(filters, req.query));
    res.json(await notificationSummary(filter));
  });

  router.patch("/read-all", protect, async (req, res) => {
    validate(empty.optional(), req.body);
    const filter = match(validate(filters.omit({ readStatus: true }), req.query));
    const result = await Notification.updateMany({ ...filter, readAt: null }, { $set: { readAt: new Date() } });
    res.json({ markedRead: result.modifiedCount });
  });

  router.patch("/:id/read", protect, async (req, res) => {
    validate(empty, req.query);
    validate(empty.optional(), req.body);
    const _id = validate(idParam, req.params.id);
    const result = await Notification.updateOne({ _id, readAt: null }, { $set: { readAt: new Date() } });
    if (!result.matchedCount && !await Notification.exists({ _id })) {
      throw new ApiError(404, "NOTIFICATION_NOT_FOUND", "Notification not found");
    }
    res.status(204).end();
  });

  return router;
}
