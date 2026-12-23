import { model, Schema } from "mongoose";

export const ADMIN_ID = "super-admin";
const adminSchema = new Schema({
  _id: { type: String, enum: [ADMIN_ID], required: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ["SUPER_ADMIN"], default: "SUPER_ADMIN", required: true },
}, { timestamps: true });

const sessionSchema = new Schema({
  _id: { type: String, required: true },
  adminId: { type: String, required: true, ref: "Admin", index: true },
  refreshHash: { type: String, required: true, select: false },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { timestamps: true });

export const Admin = model("Admin", adminSchema);
export const Session = model("Session", sessionSchema);

export async function ensureAuthIndexes() {
  await Promise.all([Admin.createIndexes(), Session.createIndexes()]);
}
