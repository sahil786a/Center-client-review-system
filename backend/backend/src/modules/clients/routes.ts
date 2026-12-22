import type { z } from "zod";
import { randomBytes, randomUUID } from "node:crypto";
import { Router } from "express";
import type { AuthConfig } from "../../config/env.js";
import { authenticate, csrf, requireAdmin } from "../../middleware/auth.js";
import { ApiError } from "../../shared/errors/api-error.js";
import { Client, type ClientRecord } from "./model.js";
import { createBody, idParam, listQuery, statusBody, updateBody, validate } from "./validation.js";

function dto(client: ClientRecord | null) {
  if (!client) throw new ApiError(404, "CLIENT_NOT_FOUND", "Client not found");
  const { _id, clientId, publicId, ownerName, businessName, slug, googleReviewUrl,
    logoUrl, status, createdAt, updatedAt, deletedAt } = client;
  return { id: _id.toString(), clientId, publicId, ownerName, businessName, slug,
    googleReviewUrl, logoUrl, status, createdAt, updatedAt, deletedAt };
}

function slugFor(name: string) {
  return name.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, "-").replace(/^-|-$/g, "") || "client";
}

async function create(input: unknown) {
  const body = validate(createBody, input);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await Client.create({
        ...body, slug: slugFor(body.businessName),
        clientId: "CL-" + randomBytes(8).toString("hex").toUpperCase(),
        publicId: randomUUID(),
      });
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === 11000)) throw error;
    }
  }
  throw new ApiError(409, "CLIENT_ID_CONFLICT", "Could not allocate client identifiers");
}

type Changes = (z.output<typeof updateBody> & { slug?: string })
  | z.output<typeof statusBody> | { status: "ARCHIVED"; deletedAt: Date };

async function change(id: unknown, fields: Changes) {
  return dto(await Client.findOneAndUpdate(
    { _id: validate(idParam, id), deletedAt: null, status: { $ne: "ARCHIVED" } },
    { $set: fields }, { returnDocument: "after", runValidators: true },
  ));
}

export function clientRoutes(config: AuthConfig) {
  const router = Router();
  const protect = csrf(config.CORS_ORIGIN);
  router.use(authenticate(config), requireAdmin);
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.post("/", protect, async (req, res) => {
    res.status(201).json({ client: dto(await create(req.body)) });
  });

  router.get("/", async (req, res) => {
    const { page, limit, search, status } = validate(listQuery, req.query);
    const pattern = search && new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const filter = {
      ...(status ? { status } : { deletedAt: null }),
      ...(pattern && { $or: [{ ownerName: pattern }, { businessName: pattern }, { clientId: pattern }] }),
    };
    const [rows, total] = await Promise.all([
      Client.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Client.countDocuments(filter),
    ]);
    res.json({ clients: rows.map(dto), pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  });

  router.get("/:id", async (req, res) => {
    const client = await Client.findOne({ _id: validate(idParam, req.params.id), deletedAt: null });
    res.json({ client: dto(client) });
  });

  router.patch("/:id", protect, async (req, res) => {
    const body = validate(updateBody, req.body);
    const fields = body.businessName ? { ...body, slug: slugFor(body.businessName) } : body;
    res.json({ client: await change(req.params.id, fields) });
  });

  router.patch("/:id/status", protect, async (req, res) => {
    res.json({ client: await change(req.params.id, validate(statusBody, req.body)) });
  });

  router.delete("/:id", protect, async (req, res) => {
    await change(req.params.id, { status: "ARCHIVED", deletedAt: new Date() });
    res.status(204).end();
  });
  return router;
}
