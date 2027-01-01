import { model, Schema } from "mongoose";

const clientId = { type: Schema.Types.ObjectId, required: true, immutable: true, ref: "Client" } as const;
const batchId = { type: Schema.Types.ObjectId, required: true, immutable: true, ref: "ImportBatch" } as const;

const batchSchema = new Schema({
  clientId,
  retiredUsedHashes: { type: [String], default: undefined, select: false },
  outcome: { type: String, required: true, enum: ["PENDING", "SUCCEEDED", "FAILED", "CONFLICT"] },
  recordCount: { type: Number, required: true, min: 0 },
  categoryCounts: [{
    _id: false,
    categoryId: { type: String, required: true },
    count: { type: Number, required: true, min: 0 },
  }],
  completedAt: { type: Date, default: null },
}, { timestamps: true, collection: "import_batches" });
batchSchema.index({ clientId: 1, createdAt: -1, _id: -1 });

export const ImportBatch = model("ImportBatch", batchSchema);

const categorySchema = new Schema({
  clientId, batchId,
  categoryId: { type: String, required: true },
  name: { type: String, required: true },
  enabled: { type: Boolean, default: true, required: true },
}, { timestamps: true, collection: "categories" });
categorySchema.index({ clientId: 1, batchId: 1, categoryId: 1 }, { unique: true });

export const languages = ["english", "hindi", "hinglish"] as const;

const draftSchema = new Schema({
  clientId, batchId,
  category: { type: String, required: true },
  draftId: { type: String, required: true },
  language: { type: String, enum: languages, required: true },
  text: { type: String, required: true },
  keywords: { type: [String], required: true, default: undefined },
  isUsed: { type: Boolean, required: true },
  contentHash: { type: String, required: true },
}, { timestamps: true, collection: "review_drafts" });
draftSchema.index({ clientId: 1, batchId: 1, draftId: 1 }, { unique: true });
draftSchema.index({ clientId: 1, batchId: 1, contentHash: 1 }, { unique: true });
draftSchema.index({ clientId: 1, batchId: 1, category: 1 });

draftSchema.index({ clientId: 1, batchId: 1, category: 1, isUsed: 1, language: 1 });
draftSchema.index({ clientId: 1, batchId: 1, language: 1, category: 1, isUsed: 1 });

export const Category = model("Category", categorySchema);
export const ReviewDraft = model("ReviewDraft", draftSchema);

export async function ensureImportIndexes() {
  await Promise.all([ImportBatch.createIndexes(), Category.createIndexes(), ReviewDraft.createIndexes()]);
}
