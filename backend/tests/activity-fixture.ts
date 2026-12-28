import { vi } from "vitest";
import { Activity } from "../src/modules/activity/model.js";
import { ImportBatch } from "../src/modules/imports/models.js";

export const adminActor = { actorId: "super-admin", requestId: crypto.randomUUID() };

export function mockActivity() {
  vi.spyOn(Activity.collection, "insertOne").mockImplementation(async doc =>
    ({ acknowledged: true, insertedId: doc._id! }));
  vi.spyOn(Activity.collection, "findOne").mockResolvedValue(null);
  vi.spyOn(ImportBatch.collection, "aggregate").mockReturnValue({ toArray: async () => [] } as never);
}

export const actions = () => vi.mocked(Activity.collection.insertOne).mock.calls.map(([doc]) => doc.action);
