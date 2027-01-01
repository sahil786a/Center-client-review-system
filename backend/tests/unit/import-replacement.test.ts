import { Activity } from "../../src/modules/activity/model.js";
import { mockActivity, adminActor } from "../activity-fixture.js";
import * as alerts from "../../src/modules/notifications/service.js";
import mongoose, { Types, type ClientSession } from "mongoose";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Client } from "../../src/modules/clients/model.js";
import { Category, ImportBatch, ReviewDraft } from "../../src/modules/imports/models.js";
import { replaceInventory } from "../../src/modules/imports/replace.js";

const target = { _id: new Types.ObjectId(), activeImportBatchId: new Types.ObjectId() };
const inventory = {
  categories: [{ categoryId: "service", name: "Service" }],
  records: [{ category: "service", draftId: "1", language: "english" as const, keywords: [], isUsed: false, text: "How was the service?", contentHash: "hash" }],
  categoryCounts: [{ categoryId: "service", count: 1 }],
};
const updated = { acknowledged: true, matchedCount: 1, modifiedCount: 1, upsertedCount: 0, upsertedId: null };
const session = {} as ClientSession;
let active: Types.ObjectId;
let aborted: boolean;

beforeEach(() => {
  mockActivity();
  vi.spyOn(alerts, "syncAlert").mockResolvedValue(undefined);
  active = target.activeImportBatchId;
  aborted = false;
  vi.spyOn(mongoose.connection, "transaction").mockImplementation(async work => {
    const snapshot = active;
    try {
      return await work(session);
    } catch (error) {
      active = snapshot;
      aborted = true;
      throw error;
    }
  });
  vi.spyOn(ImportBatch.collection, "insertOne").mockImplementation(async doc =>
    ({ acknowledged: true, insertedId: doc._id! }));
  vi.spyOn(ImportBatch.collection, "updateOne").mockResolvedValue(updated);
  vi.spyOn(Client.collection, "updateOne").mockImplementation(async (filter, update) => {
    if (!active.equals(filter.activeImportBatchId) || !("$set" in update)) {
      return { ...updated, modifiedCount: 0 };
    }
    active = update.$set!.activeImportBatchId;
    return updated;
  });
  vi.spyOn(ReviewDraft.collection, "distinct").mockResolvedValue([]);
  vi.spyOn(ImportBatch.collection, "aggregate").mockReturnValue({ toArray: async () => [] } as never);
  for (const model of [Category, ReviewDraft]) {
    vi.spyOn(model.collection, "insertMany").mockResolvedValue({
      acknowledged: true, insertedCount: 1, insertedIds: { 0: new Types.ObjectId() },
    });
    vi.spyOn(model.collection, "deleteMany").mockResolvedValue({ acknowledged: true, deletedCount: 1 });
  }
});
afterEach(() => { vi.restoreAllMocks(); });

it("replaces only the target tenant and prior batch within one transaction", async () => {
  const result = await replaceInventory(target, inventory, adminActor);
  expect(active).toEqual(result.batchId);
  expect(alerts.syncAlert).toHaveBeenCalledWith(target._id, session);
  expect(Client.collection.updateOne).toHaveBeenCalledWith(
    { _id: target._id, activeImportBatchId: target.activeImportBatchId, status: { $ne: "ARCHIVED" }, deletedAt: null },
    expect.objectContaining({ $set: expect.objectContaining({ activeImportBatchId: result.batchId }) }),
    expect.objectContaining({ session }),
  );
  for (const model of [Category, ReviewDraft]) {
    expect(model.collection.insertMany).toHaveBeenCalledWith([
      expect.objectContaining({ clientId: target._id, batchId: result.batchId }),
    ], expect.objectContaining({ session }));
    expect(model.collection.deleteMany).toHaveBeenCalledWith(
      { clientId: target._id, batchId: target.activeImportBatchId }, expect.objectContaining({ session }));
  }
  expect(ImportBatch.collection.updateOne).toHaveBeenCalledWith(
    { clientId: target._id, _id: result.batchId, outcome: "PENDING" },
    expect.objectContaining({ $set: expect.objectContaining({ outcome: "SUCCEEDED" }) }),
    expect.objectContaining({ session }));
});

it("propagates a late write failure to abort and records failure outside the transaction", async () => {
  vi.mocked(Category.collection.deleteMany).mockRejectedValueOnce(new Error("failed write"));
  await expect(replaceInventory(target, inventory, adminActor)).rejects.toThrow("failed write");
  expect(aborted).toBe(true);
  expect(alerts.syncAlert).not.toHaveBeenCalled();
  expect(active).toEqual(target.activeImportBatchId);
  expect(ImportBatch.collection.updateOne).toHaveBeenCalledWith(
    expect.objectContaining({ clientId: target._id, outcome: "PENDING" }),
    expect.objectContaining({ $set: expect.objectContaining({ outcome: "FAILED" }) }),
    expect.not.objectContaining({ session }));
});

it("allows only one competing claim against the same inventory version", async () => {
  const results = await Promise.allSettled([replaceInventory(target, inventory, adminActor), replaceInventory(target, inventory, adminActor)]);
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect(results.find(r => r.status === "rejected")).toMatchObject({ reason: { status: 409 } });
  expect(ReviewDraft.collection.insertMany).toHaveBeenCalledTimes(1);
});

it("rolls back the batch switch if its activity cannot be recorded", async () => {
  vi.mocked(Activity.collection.insertOne).mockRejectedValueOnce(new Error("activity unavailable"));
  await expect(replaceInventory(target, inventory, adminActor)).rejects.toThrow("activity unavailable");
  expect(aborted).toBe(true);
  expect(active).toEqual(target.activeImportBatchId);
  expect(Activity.collection.insertOne).toHaveBeenCalledWith(
    expect.objectContaining({ clientId: target._id, action: "INVENTORY_REPLACED" }),
    expect.objectContaining({ session }));
});

it.each(["current", "historical"])("keeps %s consumption despite a fresh upload flag", async source => {
  if (source === "current") vi.mocked(ReviewDraft.collection.distinct).mockResolvedValue(["hash"]);
  else vi.mocked(ImportBatch.collection.aggregate).mockReturnValue({
    toArray: async () => [{ _id: "hash" }],
  } as never);
  await replaceInventory(target, inventory, adminActor);
  expect(ReviewDraft.collection.insertMany).toHaveBeenCalledWith([
    expect.objectContaining({ isUsed: true }),
  ], expect.objectContaining({ session }));
});
