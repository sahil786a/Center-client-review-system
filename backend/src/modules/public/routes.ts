import { sharedLimit } from "../../middleware/shared-limit.js";
import cors from "cors";
import { json, Router, type ErrorRequestHandler, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { AppConfig } from "../../config/env.js";
import { ApiError } from "../../shared/errors/api-error.js";
import { Client } from "../clients/model.js";
import { languages } from "../imports/models.js";
import { inventory, markPromptUsed, selectPrompts } from "../inventory/service.js";
import { selectionTokens } from "./selection.js";

const uuid = z.uuidv4();
const empty = z.strictObject({});
const languageFilter = z.strictObject({ language: z.enum(languages).optional() });
const promptFilter = languageFilter.extend({
  page: z.string().regex(/^[1-9]\d{0,3}$/).transform(Number).pipe(z.int().max(2000)).optional(),
  category: z.string().trim().min(1).max(256).regex(/^[^\p{Cc}]+$/u),
});
const useBody = z.strictObject({ usageToken: z.string().min(1).max(8192) });

function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new ApiError(400, "INVALID_INPUT", "Invalid public request");
  return parsed.data;
}

function perMinute(config: AppConfig, limit: number) {
  return rateLimit({
    ...sharedLimit(config, "public-" + limit),
    windowMs: 60_000, limit, standardHeaders: "draft-7", legacyHeaders: false,
    handler: (_req, _res, next) => next(new ApiError(429, "RATE_LIMITED", "Try again later")),
  });
}

const resolveClient: RequestHandler = async (req, res, next) => {
  const publicId = parse(uuid, req.params.publicId);
  const client = await Client.findOne({ publicId, deletedAt: null, status: { $ne: "ARCHIVED" } })
    .select("businessName logoUrl googleReviewUrl status");
  if (!client) throw new ApiError(404, "CLIENT_NOT_FOUND", "Client not found");
  if (client.status !== "ACTIVE") {
    throw new ApiError(503, "CLIENT_UNAVAILABLE", "Service temporarily unavailable");
  }
  res.locals.client = {
    id: client._id.toString(), publicId, businessName: client.businessName,
    logoUrl: client.logoUrl ?? null, googleReviewUrl: client.googleReviewUrl,
  };
  next();
};

export function publicRoutes(config: AppConfig) {
  const router = Router();
  const tokens = selectionTokens(config.JWT_SECRET);
  router.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  router.use(cors({ origin: [config.PUBLIC_FRONTEND_URL, config.CORS_ORIGIN],
    methods: ["GET", "POST"], allowedHeaders: ["Content-Type"] }));
  router.use(perMinute(config, 60));

  router.get("/:publicId", resolveClient, async (req, res) => {
    parse(empty, req.query);
    const { id, businessName, logoUrl, googleReviewUrl } = res.locals.client;
    const { available } = await inventory(id);
    res.json({ businessName, logoUrl, googleReviewUrl, availability: available ? "AVAILABLE" : "DIRECT_ONLY" });
  });

  router.get("/:publicId/categories", resolveClient, async (req, res) => {
    const { categories } = await inventory(res.locals.client.id, parse(languageFilter, req.query));
    res.json({ categories: categories.filter(c => c.enabled).map(c => ({
      categoryId: c.categoryId, name: c.name, available: c.available > 0,
    })) });
  });

  router.get("/:publicId/prompts", perMinute(config, 10), resolveClient, async (req, res) => {
    const { id, publicId, googleReviewUrl } = res.locals.client;
    const filter = parse(promptFilter, req.query);
    const rows = await selectPrompts(id, filter);
    const prompts = rows.slice(0, 5).map(({ text, language, ...selection }) => ({
      text, language, ...tokens.issue(publicId, selection),
    }));
    res.json({ prompts, googleReviewUrl, ...(filter.page && { hasMore: rows.length > 5 }) });
  });

  router.post("/:publicId/prompts/:promptId/use", perMinute(config, 15), resolveClient,
    json({ limit: "10kb" }), async (req, res) => {
      parse(empty, req.query);
      const promptId = parse(uuid, req.params.promptId);
      const { usageToken } = parse(useBody, req.body);
      const { id, publicId } = res.locals.client;
      const selection = tokens.verify(publicId, promptId, usageToken);
      try {
        await markPromptUsed(id, selection);
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          throw new ApiError(409, "SELECTION_UNAVAILABLE", "Select a prompt again");
        }
        throw error;
      }
      res.status(204).end();
    });

  const invalidPath: ErrorRequestHandler = (error, _req, _res, next) => {
    if (error instanceof URIError && "status" in error && error.status === 400) {
      return next(new ApiError(400, "INVALID_INPUT", "Invalid public request"));
    }
    next(error);
  };
  router.use(invalidPath);
  return router;
}
