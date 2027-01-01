import { expect, it } from "vitest";
import { validateImport } from "../../src/modules/imports/validation.js";

const draft = { draftId: "HS0001", language: "hindi", category: "food_experience",
  text: "अपने अनुभव के बारे में बताएं।", keywords: ["food"], isUsed: true };
const sample = { categories: [draft.category], totalDrafts: 1, drafts: [draft] };
const parse = (value: unknown) => validateImport(Buffer.from(JSON.stringify(value)));

it("preserves all fields and counts unused categories", () => {
  const { inventory, preview } = parse({ ...sample, categories: [draft.category, "other"] });
  expect(inventory.records[0]).toMatchObject(draft);
  expect(preview.categoryCounts).toEqual([{ categoryId: draft.category, count: 1 }, { categoryId: "other", count: 0 }]);
  expect(preview.valid).toBe(true);
});

it("rejects duplicate categories, missing references, count mismatches and extra fields", () => {
  for (const invalid of [
    { ...sample, categories: [draft.category, draft.category] },
    { ...sample, categories: ["other"] },
    { ...sample, categories: [42] },
    { ...sample, totalDrafts: 0 },
    { ...sample, totalDrafts: "1" },
    { ...sample, clientId: "other" },
    { ...sample, drafts: [null] },
    { ...sample, drafts: {} },
  ]) expect(parse(invalid).preview.valid).toBe(false);
});

it("requires exact types, supported languages, non-empty identifiers and bounded text and keywords", () => {
  for (const change of [
    { draftId: " " }, { draftId: 1 }, { category: [] }, { language: "french" }, { text: "  " },
    { text: "a".repeat(1001) }, { keywords: "food" }, { keywords: [1] }, { keywords: Array(21).fill("x") },
    { isUsed: 1 }, { isUsed: undefined }, { batchId: "injected" }, { clientId: "other" },
  ]) expect(parse({ ...sample, drafts: [{ ...draft, ...change }] }).preview.valid).toBe(false);
  const max = { ...draft, text: "😀".repeat(1000), keywords: Array(20).fill("x") };
  expect(parse({ ...sample, drafts: [max] }).preview.valid).toBe(true);
});

it("detects normalized duplicate text across categories and independent duplicate IDs", () => {
  const first = { ...draft, text: "Describe your visit." };
  const { preview } = parse({ categories: [draft.category, "service"], totalDrafts: 3, drafts: [
    first, { ...draft, category: "service", draftId: "HS0002", text: "  ＤESCRIBE  your\nvisit. " }, draft,
  ] });
  expect(preview).toMatchObject({ valid: false, validRecords: 1, duplicates: 2, errors: [
    { path: "drafts.1.text", code: "DUPLICATE_CONTENT" }, { path: "drafts.2.draftId", code: "DUPLICATE_ID" },
  ] });
});

it("accepts 100 categories and 10,000 unique drafts and rejects either limit exceeded", () => {
  const categories = Array.from({ length: 100 }, (_, i) => "c" + i);
  const drafts = Array.from({ length: 10000 }, (_, i) => ({
    ...draft, draftId: "id" + i, text: "Describe experience " + i, category: categories[i % 100],
  }));
  const full = { categories, drafts, totalDrafts: drafts.length };
  expect(parse(full).preview).toMatchObject({ valid: true, validRecords: 10000 });
  expect(parse({ ...sample, categories: [...categories, draft.category] }).preview.valid).toBe(false);
  expect(parse({ ...full, drafts: [...drafts, draft] }).preview.valid).toBe(false);
});

it("bounds the number of returned errors", () => {
  const { preview } = parse({ ...sample, totalDrafts: 110, drafts: Array(110).fill(null) });
  expect(preview.errorCount).toBe(110);
  expect(preview.errors).toHaveLength(100);
});

it("rejects identifiers unusable in public queries, paths or usage tokens", () => {
  for (const category of [".", "..", "a\nb", "a".repeat(257), "\ud800"]) {
    expect(parse({ ...sample, categories: [category], drafts: [{ ...draft, category }] }).preview.valid).toBe(false);
  }
  expect(parse({ ...sample, drafts: [{ ...draft, draftId: "a".repeat(8192) }] }).preview.valid).toBe(false);
});
