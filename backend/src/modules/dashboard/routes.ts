import { Router } from "express";
import { z } from "zod";
import type { AuthConfig } from "../../config/env.js";
import { authenticate, requireAdmin } from "../../middleware/auth.js";
import { actions } from "../activity/model.js";
import { listQuery, validate } from "../clients/validation.js";
import { inventoryAlerts, recentActivity, summary } from "./service.js";

const empty = z.strictObject({});
const pagination = empty.extend({ page: listQuery.shape.page, limit: listQuery.shape.limit });
const activity = pagination.extend({ action: z.enum(actions).optional() });

export function dashboardRoutes(config: AuthConfig) {
  const router = Router();
  router.use(authenticate(config), requireAdmin);
  router.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  router.get("/summary", async (req, res) => {
    validate(empty, req.query);
    res.json(await summary());
  });
  router.get("/activity", async (req, res) => {
    const { page, limit, action } = validate(activity, req.query);
    res.json(await recentActivity(page, limit, action));
  });
  router.get("/inventory-alerts", async (req, res) => {
    const { page, limit } = validate(pagination, req.query);
    res.json(await inventoryAlerts(page, limit));
  });
  return router;
}
