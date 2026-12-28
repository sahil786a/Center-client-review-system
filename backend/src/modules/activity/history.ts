import { type ClientSession, Types } from "mongoose";
import { z } from "zod";
import { ApiError } from "../../shared/errors/api-error.js";
import { Client } from "../clients/model.js";
import { idParam, listQuery, validate } from "../clients/validation.js";
import { ImportBatch } from "../imports/models.js";
import { Activity, actions } from "./model.js";

const date = z.iso.datetime({ offset: true }).pipe(z.coerce.date()).optional();
const page = z.strictObject({
  page: listQuery.shape.page, limit: listQuery.shape.limit, from: date, to: date,
});
const activityQuery = page.extend({ action: z.enum(actions).optional() });
const importQuery = page.extend({ outcome: z.enum(["PENDING", "SUCCEEDED", "FAILED", "CONFLICT"]).optional() });
const newest = { createdAt: -1, _id: -1 } as const;

async function scope(id: unknown, { from, to }: z.output<typeof page>) {
  if (from && to && from >= to) throw new ApiError(400, "INVALID_RANGE", "from must precede to");
  const clientId = new Types.ObjectId(validate(idParam, id));
  if (!await Client.exists({ _id: clientId })) throw new ApiError(404, "CLIENT_NOT_FOUND", "Client not found");
  return { clientId, ...((from || to) && { createdAt: { ...(from && { $gte: from }), ...(to && { $lt: to }) } }) };
}

function activityDto(row: ReturnType<typeof Activity.hydrate>) {
  const { _id, action, actorType, actorId, requestId, createdAt, metadata } = row;
  const { fields, categoryRef, batchId, resetEventId } = metadata;
  return { id: _id, action, actorType, actorId, requestId, createdAt,
    metadata: { fields, categoryRef, batchId, resetEventId } };
}

export async function activityHistory(id: unknown, query: unknown) {
  const options = validate(activityQuery, query);
  const { page, limit, action } = options;
  const filter = { ...await scope(id, options), ...(action && { action }) };
  const [rows, total] = await Promise.all([
    Activity.find(filter).sort(newest).skip((page - 1) * limit).limit(limit),
    Activity.countDocuments(filter),
  ]);
  return { activities: rows.map(activityDto), pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
}

export async function importHistory(id: unknown, query: unknown) {
  const options = validate(importQuery, query);
  const { page, limit, outcome } = options;
  const filter = { ...await scope(id, options), ...(outcome && { outcome }) };
  const [rows, total] = await Promise.all([
    ImportBatch.find(filter).sort(newest).skip((page - 1) * limit).limit(limit).lean(),
    ImportBatch.countDocuments(filter),
  ]);
  const imports = rows.map(({ _id, outcome, recordCount, categoryCounts, createdAt, completedAt }) => ({
    batchId: _id, outcome, recordCount, categoryCounts: categoryCounts.map(({ categoryId, count }) =>
      ({ categoryId, count })), createdAt, completedAt,
  }));
  return { imports, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
}

export async function historySummary(clientId: Types.ObjectId, session: ClientSession) {
  const latest = await Activity.findOne({ clientId }).sort(newest).session(session);
  const [summary] = await ImportBatch.aggregate([
    { $match: { clientId } },
    { $group: { _id: null, total: { $sum: 1 },
      successful: { $sum: { $cond: [{ $eq: ["$outcome", "SUCCEEDED"] }, 1, 0] } },
      latestAttemptAt: { $max: "$createdAt" },
      latestSuccessAt: { $max: { $cond: [{ $eq: ["$outcome", "SUCCEEDED"] }, "$completedAt", null] } },
    } },
    { $project: { _id: 0 } },
  ]).session(session);
  return { latestActivity: latest ? activityDto(latest) : null,
    importSummary: summary ?? { total: 0, successful: 0, latestAttemptAt: null, latestSuccessAt: null } };
}
