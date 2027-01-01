import { Schema, model } from "mongoose";

export const actions = [
  "CLIENT_CREATED", "PROFILE_UPDATED", "CLIENT_ACTIVATED", "CLIENT_DEACTIVATED",
  "CLIENT_ARCHIVED", "CLIENT_RESTORED", "LOGO_UPLOADED", "LOGO_REPLACED", "LOGO_REMOVED",
  "CATEGORY_UPDATED", "CATEGORY_ENABLED", "CATEGORY_DISABLED",
  "INVENTORY_IMPORTED", "INVENTORY_REPLACED", "INVENTORY_RESET",
] as const;
export const fields = ["ownerName", "businessName", "googleReviewUrl", "name", "enabled"] as const;

// Transaction rollback must not restore an undeclared __v on strict metadata.
const metadata = new Schema({
  fields: { type: [String], enum: fields, default: undefined },
  batchId: Schema.Types.ObjectId,
  categoryRef: Schema.Types.ObjectId,
  resetEventId: Schema.Types.ObjectId,
}, { _id: false, versionKey: false, strict: "throw" });

const schema = new Schema({
  clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
  action: { type: String, enum: actions, required: true },
  actorType: { type: String, enum: ["SUPER_ADMIN"], required: true },
  actorId: { type: String, required: true, ref: "Admin" },
  metadata: { type: metadata, required: true, default: () => ({}) },
  requestId: { type: String, required: true },
  retryKey: { type: String, required: true, select: false },
  createdAt: { type: Date, default: Date.now, required: true },
}, { collection: "activity_logs", versionKey: false, strict: "throw", minimize: false });

schema.index({ clientId: 1, createdAt: -1, _id: -1 });
schema.index({ clientId: 1, action: 1, createdAt: -1, _id: -1 });
schema.index({ createdAt: -1, _id: -1 });
schema.index({ action: 1, createdAt: -1, _id: -1 });
schema.index({ retryKey: 1 }, { unique: true });

function rejectChange(): never {
  throw new Error("Activity logs are append-only");
}
schema.pre("save", function () { if (!this.isNew) rejectChange(); });
schema.pre(["updateOne", "updateMany", "replaceOne", "findOneAndUpdate", "findOneAndReplace",
  "deleteOne", "deleteMany", "findOneAndDelete"], rejectChange);
schema.pre("deleteOne", { document: true, query: false }, rejectChange);
schema.pre("bulkWrite", rejectChange);

export const Activity = model("Activity", schema);
