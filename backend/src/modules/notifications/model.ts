import { model, Schema } from "mongoose";

export const severities = ["WARNING", "CRITICAL"] as const;
export const statuses = ["ACTIVE", "RESOLVED"] as const;

const schema = new Schema({
  clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true, immutable: true },
  type: { type: String, enum: ["INVENTORY_LOW", "INVENTORY_EXHAUSTED"], required: true },
  severity: { type: String, enum: severities, required: true },
  message: { type: String, required: true },
  availableCount: { type: Number, required: true, min: 0 },
  status: { type: String, enum: statuses, required: true, default: "ACTIVE" },
  readAt: { type: Date, default: null },
  resolvedAt: { type: Date, default: null },
}, { timestamps: true });

schema.index({ clientId: 1 }, { unique: true, partialFilterExpression: { status: "ACTIVE" } });
schema.index({ createdAt: -1, _id: -1 });
schema.index({ clientId: 1, createdAt: -1, _id: -1 });
schema.index({ status: 1, readAt: 1, severity: 1 });

export const Notification = model("Notification", schema);
