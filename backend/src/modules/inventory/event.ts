import { model, Schema } from "mongoose";

// Keep prompt history independent of the drafts removed by batch replacement.
const schema = new Schema({
  clientId: { type: Schema.Types.ObjectId, required: true, ref: "Client" },
  batchId: { type: Schema.Types.ObjectId, required: true, ref: "ImportBatch" },
  epoch: { type: Number, required: true },
  action: { type: String, enum: ["USED", "RESET"], required: true },
  draftId: String,
  category: String,
  clearedDraftIds: { type: [String], default: undefined },
}, { collection: "prompt_events", timestamps: true });

schema.index({ clientId: 1, batchId: 1, createdAt: -1 });
schema.index({ clientId: 1, batchId: 1, epoch: 1, draftId: 1 }, {
  unique: true, partialFilterExpression: { action: "USED" },
});

export const PromptEvent = model("PromptEvent", schema);
