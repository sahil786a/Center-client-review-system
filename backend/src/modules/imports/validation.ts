import { createHash } from "node:crypto";
import { z } from "zod";
import { readJson } from "./json.js";

const identifier = z.string().trim().min(1).max(256).regex(/^[^\p{Cc}\p{Cs}]+$/u);
const categoryId = identifier.refine(value => value !== "." && value !== "..");
// Check lengths before traversing potentially oversized arrays with Zod.
const boundedArray = (limit: number) => z.custom<unknown[]>(
  value => Array.isArray(value) && value.length <= limit,
);
const draft = z.strictObject({
  draftId: identifier,
  language: z.enum(["english", "hindi", "hinglish"]),
  category: categoryId,
  text: z.string().refine(value => value.length <= 2000 && value.trim().length > 0 && Array.from(value).length <= 1000),
  keywords: boundedArray(20).pipe(z.array(z.string())),
  isUsed: z.boolean(),
});
type Draft = z.infer<typeof draft>;

export interface Inventory {
  categories: { categoryId: string; name: string }[];
  records: (Draft & { contentHash: string })[];
  categoryCounts: { categoryId: string; count: number }[];
}

const document = z.strictObject({
  categories: boundedArray(100),
  totalDrafts: z.int().min(0).max(10000),
  drafts: boundedArray(10000),
});

export function validateImport(data: Buffer) {
  const inventory: Inventory = { categories: [], records: [], categoryCounts: [] };
  const errors: { path: string; code: string }[] = [];
  let errorCount = 0;
  let duplicates = 0;
  function report(path: string, code: string) {
    errorCount++;
    if (errors.length < 100) errors.push({ path, code });
  }

  const parsed = document.safeParse(readJson(data));
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const code = issue.code === "custom" ? "INVALID_ARRAY_OR_LIMIT" : issue.code;
      report(issue.path.join(".") || "$", code);
    }
  } else {
    const { categories, drafts, totalDrafts } = parsed.data;
    if (drafts.length !== totalDrafts) report("totalDrafts", "COUNT_MISMATCH");
    const counts = new Map<string, number>();
    categories.forEach((item, i) => {
      const category = categoryId.safeParse(item);
      if (!category.success) return report("categories." + i, "INVALID_CATEGORY");
      if (counts.has(category.data)) return report("categories." + i, "DUPLICATE_CATEGORY");
      counts.set(category.data, 0);
      inventory.categories.push({ categoryId: category.data, name: category.data });
    });

    const ids = new Set<string>();
    const hashes = new Set<string>();
    drafts.forEach((item, i) => {
      const path = "drafts." + i;
      const result = draft.safeParse(item);
      if (!result.success) {
        for (const issue of result.error.issues) report([path, ...issue.path].join("."), issue.code);
        return;
      }
      const record = result.data;
      const normalized = record.text.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
      const contentHash = createHash("sha256").update(normalized).digest("hex");
      const duplicateId = ids.has(record.draftId);
      const duplicateText = hashes.has(contentHash);
      if (duplicateId) report(path + ".draftId", "DUPLICATE_ID");
      if (duplicateText) report(path + ".text", "DUPLICATE_CONTENT");
      if (duplicateId || duplicateText) duplicates++;
      ids.add(record.draftId);
      hashes.add(contentHash);
      const count = counts.get(record.category);
      if (count === undefined) return report(path + ".category", "UNKNOWN_CATEGORY");
      if (duplicateId || duplicateText) return;
      counts.set(record.category, count + 1);
      inventory.records.push({ ...record, contentHash });
    });
    inventory.categoryCounts = Array.from(counts, ([categoryId, count]) => ({ categoryId, count }));
  }
  const preview = {
    valid: errorCount === 0,
    totalDrafts: parsed.data?.drafts.length ?? null,
    validRecords: inventory.records.length,
    categoryCounts: inventory.categoryCounts,
    duplicates, errorCount, errors,
  };
  return { preview, inventory };
}
