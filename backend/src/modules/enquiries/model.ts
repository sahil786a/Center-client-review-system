import { type InferSchemaType, type Types, model, Schema } from "mongoose";

export const statuses = ["NEW", "CONTACTED", "CLOSED"] as const;
const schema = new Schema({
  name: { type: String, required: true, maxlength: 120 },
  email: { type: String, required: true, maxlength: 254 },
  contactNumber: { type: String, required: true, maxlength: 16 },
  description: { type: String, required: true, maxlength: 2000 },
  status: { type: String, enum: statuses, required: true, default: "NEW" },
  adminNotes: { type: String, maxlength: 4000, default: "" },
  contactedAt: { type: Date, default: null },
  closedAt: { type: Date, default: null },
  submissionKey: { type: String, required: true, select: false, immutable: true },
}, { collection: "enquiries", timestamps: true, strict: "throw" });

schema.index({ createdAt: -1, _id: -1 });
schema.index({ status: 1, createdAt: -1, _id: -1 });
schema.index({ submissionKey: 1 }, { unique: true });

export type EnquiryRecord = InferSchemaType<typeof schema> & { _id: Types.ObjectId };
export const Enquiry = model("Enquiry", schema);
