import { model, Schema, type InferSchemaType, type Types } from "mongoose";

export const statuses = ["ACTIVE", "INACTIVE", "ARCHIVED"] as const;

const schema = new Schema({
  clientId: { type: String, required: true, unique: true, immutable: true },
  publicId: { type: String, required: true, unique: true, immutable: true },
  ownerName: { type: String, required: true, maxlength: 120 },
  businessName: { type: String, required: true, maxlength: 160 },
  slug: { type: String, required: true },
  googleReviewUrl: { type: String, required: true, maxlength: 2048 },
  logoUrl: { type: String, default: null },
  status: { type: String, enum: statuses, default: "ACTIVE", required: true },
  deletedAt: { type: Date, default: null },
}, { timestamps: true });

schema.index({ deletedAt: 1, createdAt: -1, _id: -1 });
schema.index({ status: 1, createdAt: -1, _id: -1 });

export const Client = model("Client", schema);
export type ClientRecord = InferSchemaType<typeof schema> & { _id: Types.ObjectId };
