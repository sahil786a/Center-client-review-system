import { sharedLimit } from "../../middleware/shared-limit.js";
import cors from "cors";
import { json, Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { AppConfig } from "../../config/env.js";
import { authenticate, csrf, requireAdmin } from "../../middleware/auth.js";
import { ApiError } from "../../shared/errors/api-error.js";
import { idParam, listQuery } from "../clients/validation.js";
import { Enquiry, type EnquiryRecord, statuses } from "./model.js";
import { changeStatus, enquirySummary, missing, submit } from "./service.js";

const empty = z.strictObject({});
const statusBody = z.strictObject({ status: z.enum(statuses) });
const list = listQuery.extend({ status: statusBody.shape.status.optional() });
const text = (limit: number) => z.string().trim().normalize().max(limit)
  .refine(value => !/[\p{Cc}\p{Cf}<>]/u.test(value.replace(/[\r\n\t]/g, "")));
const notes = z.strictObject({ adminNotes: text(4000) });
const submission = z.strictObject({
  name: z.string().trim().normalize().min(1).max(120).regex(/^[^\p{Cc}\p{Cf}<>]+$/u)
    .transform(value => value.replace(/\s+/gu, " ")),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  contactNumber: z.string().trim().max(32)
    .refine(value => /^\+?\d+(?:[ .-]\d+)*$/.test(value.replace(/\((\d+)\)/g, "$1")))
    .transform(value => value.replace(/[ ().-]/g, ""))
    .pipe(z.string().regex(/^(?:\+[1-9]|\d)\d{6,14}$/)),
  description: text(2000).refine(value => value.length > 0),
});

function parse<T extends z.ZodType>(schema: T, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiError(400, "INVALID_INPUT", "Invalid enquiry request");
  return result.data;
}

const noStore: RequestHandler = (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
};

export function publicEnquiries(config: AppConfig) {
  const router = Router();
  router.use(noStore, cors({ origin: [config.PUBLIC_FRONTEND_URL, config.CORS_ORIGIN],
    methods: ["POST"], allowedHeaders: ["Content-Type"] }));
  const limit = rateLimit({
    ...sharedLimit(config, "enquiries"),
    windowMs: 15 * 60_000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false,
    handler: (_req, _res, next) => next(new ApiError(429, "RATE_LIMITED", "Try again later")),
  });
  router.post("/", limit, json({ limit: "16kb", inflate: false }), async (req, res) => {
    parse(empty, req.query);
    await submit(parse(submission, req.body), config.JWT_SECRET);
    res.status(201).json({ received: true });
  });
  return router;
}

function dto(row: EnquiryRecord, detail = false) {
  const { _id, name, email, contactNumber, status, contactedAt, closedAt, createdAt, updatedAt } = row;
  return { id: _id, name, email, contactNumber, status, contactedAt, closedAt, createdAt, updatedAt,
    ...(detail && { description: row.description, adminNotes: row.adminNotes }) };
}

export function adminEnquiries(config: AppConfig) {
  const router = Router();
  const protect = csrf(config.CORS_ORIGIN);
  router.use(noStore, authenticate(config), requireAdmin);

  router.get("/", async (req, res) => {
    const { page, limit, search, status } = parse(list, req.query);
    const pattern = search && new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const filter = {
      ...(status && { status }),
      ...(pattern && { $or: [{ name: pattern }, { email: pattern }, { contactNumber: pattern }] }),
    };
    const count = Enquiry.countDocuments(filter);
    if (!status && !search) count.hint({ _id: 1 });
    const [rows, total] = await Promise.all([
      Enquiry.find(filter).select("-description -adminNotes").sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit).limit(limit).lean(), count,
    ]);
    res.json({ enquiries: rows.map(row => dto(row)), pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  });

  router.get("/summary", async (req, res) => {
    parse(empty, req.query);
    res.json(await enquirySummary());
  });

  router.get("/:id", async (req, res) => {
    parse(empty, req.query);
    const row = await Enquiry.findById(parse(idParam, req.params.id));
    if (!row) throw missing();
    res.json({ enquiry: dto(row, true) });
  });

  router.patch("/:id/status", protect, async (req, res) => {
    parse(empty, req.query);
    const { status } = parse(statusBody, req.body);
    const row = await changeStatus(parse(idParam, req.params.id), status);
    res.json({ enquiry: dto(row, true) });
  });

  router.patch("/:id/notes", protect, async (req, res) => {
    parse(empty, req.query);
    const { adminNotes } = parse(notes, req.body);
    const row = await Enquiry.findByIdAndUpdate(parse(idParam, req.params.id), { $set: { adminNotes } },
      { returnDocument: "after", runValidators: true });
    if (!row) throw missing();
    res.json({ enquiry: dto(row, true) });
  });
  return router;
}
