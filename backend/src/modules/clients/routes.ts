import { deletePermanently, restoreClient } from "./lifecycle.js";
import { actor, record, type Actor } from "../activity/record.js";
import { activityHistory, importHistory, historySummary } from "../activity/history.js";
import mongoose from "mongoose";
import { profileWarning, syncAlert } from "../notifications/service.js";
import { inventory, inventorySnapshot, resetInventory, updateCategory } from "../inventory/service.js";
import { importRoutes } from "../imports/routes.js";
import QRCode from "qrcode";
import type { LogoStorage } from "../../providers/storage/logos.js";
import { receiveLogo } from "./png.js";
import { changeLogo } from "./logos.js";
import { z } from "zod";
import { randomBytes, randomUUID } from "node:crypto";
import { Router } from "express";
import type { AppConfig } from "../../config/env.js";
import { authenticate, csrf, requireAdmin } from "../../middleware/auth.js";
import { ApiError } from "../../shared/errors/api-error.js";
import { Client, type ClientRecord } from "./model.js";
import { createBody, idParam, listQuery, statusBody, updateBody, validate } from "./validation.js";

function publicUrl(frontend: string, publicId: string) {
  return frontend + "/r/" + encodeURIComponent(publicId);
}

function clientDto(frontend: string, client: ClientRecord | null) {
  if (!client) throw new ApiError(404, "CLIENT_NOT_FOUND", "Client not found");
  const { _id, clientId, publicId, ownerName, businessName, slug, googleReviewUrl,
    logoUrl, status, createdAt, updatedAt, deletedAt } = client;
  return { id: _id.toString(), publicUrl: publicUrl(frontend, publicId), clientId, publicId, ownerName, businessName, slug,
    googleReviewUrl, logoUrl, status, createdAt, updatedAt, deletedAt };
}

function slugFor(name: string) {
  return name.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, "-").replace(/^-|-$/g, "") || "client";
}

async function create(input: unknown, by: Actor) {
  const body = validate(createBody, input);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await mongoose.connection.transaction(async session => {
        const client = new Client({
          ...body, slug: slugFor(body.businessName),
          clientId: "CL-" + randomBytes(8).toString("hex").toUpperCase(),
          publicId: randomUUID(),
        });
        await client.save({ session });
        await record(session, client._id, by, "CLIENT_CREATED");
        return client;
      });
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === 11000)) throw error;
    }
  }
  throw new ApiError(409, "CLIENT_ID_CONFLICT", "Could not allocate client identifiers");
}

type Changes = (z.output<typeof updateBody> & { slug?: string })
  | z.output<typeof statusBody> | { status: "ARCHIVED"; deletedAt: Date };

function change(id: unknown, fields: Changes, by: Actor) {
  const _id = validate(idParam, id);
  return mongoose.connection.transaction(async session => {
    const client = await Client.findOneAndUpdate(
      { _id, deletedAt: null, status: { $ne: "ARCHIVED" } },
      { $set: fields }, { returnDocument: "after", runValidators: true, session },
    );
    if (!client) throw new ApiError(404, "CLIENT_NOT_FOUND", "Client not found");
    if ("status" in fields) {
      await syncAlert(client._id, session);
      const actions = { ACTIVE: "CLIENT_ACTIVATED", INACTIVE: "CLIENT_DEACTIVATED", ARCHIVED: "CLIENT_ARCHIVED" } as const;
      await record(session, client._id, by, actions[fields.status]);
    } else {
      const keys = ["ownerName", "businessName", "googleReviewUrl"] as const;
      await record(session, client._id, by, "PROFILE_UPDATED", { fields: keys.filter(k => k in fields) });
    }
    return client;
  });
}

const detailQuery = z.strictObject({ includeArchived: z.enum(["true", "false"]).optional() });

export function clientRoutes(config: AppConfig, storage: LogoStorage) {
  const dto = (client: ClientRecord | null) => clientDto(config.PUBLIC_FRONTEND_URL, client);
  const router = Router();
  const protect = csrf(config.CORS_ORIGIN);
  router.use(authenticate(config), requireAdmin);
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.get("/:id/activity", async (req, res) => {
    res.json(await activityHistory(req.params.id, req.query));
  });

  router.get("/:id/imports", async (req, res) => {
    res.json(await importHistory(req.params.id, req.query));
  });

  router.use("/:id/imports", protect, importRoutes(config.JWT_SECRET));

  router.get("/:id/categories", async (req, res) => {
    const { batchId, epoch, categories } = await inventory(req.params.id, req.query);
    res.json({ batchId, epoch, categories });
  });

  router.patch("/:id/categories/:categoryId", protect, async (req, res) => {
    res.json(await updateCategory(req.params.id, req.params.categoryId, req.body, actor(req, res)));
  });

  router.get("/:id/inventory", async (req, res) => {
    res.json(await inventory(req.params.id, req.query));
  });

  router.post("/:id/inventory/reset", protect, async (req, res) => {
    res.json(await resetInventory(req.params.id, req.body, actor(req, res)));
  });

  router.post("/", protect, async (req, res) => {
    res.status(201).json({ client: dto(await create(req.body, actor(req, res))) });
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
    const _id = validate(idParam, req.params.id);
    const { includeArchived } = validate(detailQuery, req.query);
    const profile = await mongoose.connection.transaction(async session => {
      const client = await Client.findOne({ _id, ...(includeArchived !== "true" && { deletedAt: null }) }).session(session);
      if (!client) throw new ApiError(404, "CLIENT_NOT_FOUND", "Client not found");
      const counts = await inventorySnapshot(client, session);
      const history = await historySummary(client._id, session);
      return { ...dto(client), inventory: counts, ...history, ...profileWarning(client, counts.available) };
    }, { readConcern: { level: "snapshot" } });
    res.json({ client: profile });
  });

  router.post("/:id/logo", protect, receiveLogo, async (req, res) => {
    res.json({ client: dto(await changeLogo(storage, req.params.id, actor(req, res), req.file)) });
  });

  router.delete("/:id/logo", protect, async (req, res) => {
    await changeLogo(storage, req.params.id, actor(req, res));
    res.status(204).end();
  });

  router.get("/:id/qr", async (req, res) => {
    const client = dto(await Client.findOne({ _id: validate(idParam, req.params.id),
      deletedAt: null, status: { $ne: "ARCHIVED" } }));
    const png = await QRCode.toBuffer(client.publicUrl, {
      // qrcode floors the scaled module count. Compensate for a one-ULP
      // rounding loss (for example, 1024 / 49 * 49 is just below 1024).
      type: "png", width: 1024 * (1 + Number.EPSILON), margin: 4, errorCorrectionLevel: "H",
    });
    res.attachment("client-qr.png").type("png").send(png);
  });

  router.patch("/:id", protect, async (req, res) => {
    const body = validate(updateBody, req.body);
    const fields = body.businessName ? { ...body, slug: slugFor(body.businessName) } : body;
    res.json({ client: dto(await change(req.params.id, fields, actor(req, res))) });
  });

  router.patch("/:id/status", protect, async (req, res) => {
    res.json({ client: dto(await change(req.params.id, validate(statusBody, req.body), actor(req, res))) });
  });

  router.post("/:id/restore", protect, async (req, res) => {
    res.json({ client: dto(await restoreClient(req.params.id, actor(req, res))) });
  });

  router.delete("/:id/permanent", protect, async (req, res) => {
    await deletePermanently(req.params.id, req.body, actor(req, res), storage);
    res.status(204).end();
  });

  router.delete("/:id", protect, async (req, res) => {
    await change(req.params.id, { status: "ARCHIVED", deletedAt: new Date() }, actor(req, res));
    res.status(204).end();
  });
  return router;
}
