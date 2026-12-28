import { createHmac } from "node:crypto";
import type { ClientSession } from "mongoose";
import { ApiError } from "../../shared/errors/api-error.js";
import { Enquiry, type EnquiryRecord } from "./model.js";

type Submission = Pick<EnquiryRecord, "name" | "email" | "contactNumber" | "description">;

export async function submit(input: Submission, secret: string) {
  const bucket = Math.floor(Date.now() / 600_000);
  const normalize = (text: string) => text.toLowerCase().replace(/\s+/gu, " ");
  const submissionKey = createHmac("sha256", secret).update(JSON.stringify([
    "enquiry", bucket, normalize(input.name), input.email, input.contactNumber, normalize(input.description),
  ])).digest("hex");
  try {
    await Enquiry.create({ ...input, submissionKey });
  } catch (error) {
    // Only a collision on our submission key is a successful retry.
    if (error instanceof Error && "code" in error && error.code === 11000 &&
        "keyPattern" in error && (error.keyPattern as Record<string, unknown>)?.submissionKey === 1) return;
    throw error;
  }
}

export async function enquirySummary(session: ClientSession | null = null) {
  const rows = await Enquiry.aggregate<{ _id: EnquiryRecord["status"]; count: number }>([
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]).hint({ status: 1, createdAt: -1, _id: -1 }).session(session);
  const counts = new Map(rows.map(row => [row._id, row.count]));
  return { total: rows.reduce((sum, row) => sum + row.count, 0),
    new: counts.get("NEW") ?? 0, contacted: counts.get("CONTACTED") ?? 0, closed: counts.get("CLOSED") ?? 0 };
}

export const missing = () => new ApiError(404, "ENQUIRY_NOT_FOUND", "Enquiry not found");

export async function changeStatus(id: string, status: EnquiryRecord["status"]) {
  if (status !== "NEW") {
    const allowed: EnquiryRecord["status"][] = status === "CONTACTED" ? ["NEW"] : ["NEW", "CONTACTED"];
    const timestamp = status === "CONTACTED" ? { contactedAt: true as const } : { closedAt: true as const };
    const updated = await Enquiry.findOneAndUpdate(
      { _id: id, status: { $in: allowed } },
      { $set: { status }, $currentDate: timestamp },
      { returnDocument: "after", runValidators: true },
    );
    if (updated) return updated;
  }
  const current = await Enquiry.findById(id);
  if (!current) throw missing();
  if (current.status !== status) throw new ApiError(409, "INVALID_TRANSITION", "Cannot reverse enquiry status");
  return current;
}
