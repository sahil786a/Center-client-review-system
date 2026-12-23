import { Router } from "express";
import { databaseReady } from "../../config/database.js";
import { ApiError } from "../../shared/errors/api-error.js";

export const healthRoutes = Router();

healthRoutes.get("/", (_req, res) => {
  res.json({ status: "ok" });
});

healthRoutes.get("/ready", (_req, res) => {
  if (!databaseReady()) {
    throw new ApiError(503, "DATABASE_UNAVAILABLE", "Database unavailable");
  }
  res.json({ status: "ready" });
});
