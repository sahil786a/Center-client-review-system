import { ApiError } from "./shared/errors/api-error.js";
import { adminEnquiries, publicEnquiries } from "./modules/enquiries/routes.js";
import { dashboardRoutes } from "./modules/dashboard/routes.js";
import { notificationRoutes } from "./modules/notifications/routes.js";
import { publicRoutes } from "./modules/public/routes.js";
import { localLogos } from "./providers/storage/logos.js";
import { logoPrefix, serveLogo } from "./modules/clients/logos.js";
import { clientRoutes } from "./modules/clients/routes.js";
import { randomUUID } from "node:crypto";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { authRoutes } from "./modules/auth/routes.js";
import type { AppConfig } from "./config/env.js";
import { logger } from "./config/logger.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { healthRoutes } from "./modules/health/routes.js";

export function createApp(config: AppConfig, storage = localLogos(), ready?: () => Promise<void>) {
  const app = express();
  app.use(pinoHttp({
    logger,
    genReqId(_req, res) {
      const id = randomUUID();
      res.setHeader("X-Request-ID", id);
      return id;
    },
    serializers: {
      req: req => ({ id: req.id, method: req.method }),
      res: res => ({ statusCode: res.statusCode }),
    },
  }));
  app.use(helmet());
  if (ready) app.use(async (req, res, next) => {
    if (req.method !== "OPTIONS" && !(req.method === "GET" && req.path === "/api/v1/health")) {
      try {
        await ready();
      } catch {
        logger.error({ requestId: req.id }, "Atlas unavailable");
        const origin = req.get("origin");
        if (origin === config.CORS_ORIGIN || origin === config.PUBLIC_FRONTEND_URL) {
          res.set("Access-Control-Allow-Origin", origin);
          if (origin === config.CORS_ORIGIN) res.set("Access-Control-Allow-Credentials", "true");
        }
        throw new ApiError(503, "DATABASE_UNAVAILABLE", "Database unavailable");
      }
    }
    next();
  });
  // Cover early authentication failures and JSON parser errors as well as successful responses.
  app.use(["/api/v1/admin", "/api/v1/auth"], (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.use("/api/v1/public/enquiries", publicEnquiries(config));
  app.use("/api/v1/public/clients", publicRoutes(config));
  app.use(cors({ origin: [config.CORS_ORIGIN], credentials: true, allowedHeaders: ["Content-Type", "X-CSRF-Protection", "X-Import-Confirmation", "X-Preview-Digest", "Idempotency-Key"] }));
  app.use(cookieParser());
  app.use(express.json({ limit: "100kb" }));
  app.use("/api/v1/health", healthRoutes);
  app.use("/api/v1/auth", authRoutes(config));
  app.use("/api/v1/admin/enquiries", adminEnquiries(config));
  app.use("/api/v1/admin/dashboard", dashboardRoutes(config));
  app.use("/api/v1/admin/notifications", notificationRoutes(config));
  app.use("/api/v1/admin/clients", clientRoutes(config, storage));
  app.get(logoPrefix + ":key", serveLogo(storage));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
