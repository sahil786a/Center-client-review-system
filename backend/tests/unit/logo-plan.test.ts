import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { planLogos } from "../../scripts/logos/plan.js";

const filename = () => randomUUID() + ".png";
const url = (name: string) => "/api/v1/assets/logos/" + name;
const sha256 = "a".repeat(64);

it("separates safe logo copies from duplicates, conflicts and unresolved assets", () => {
  const copy = filename(), same = filename(), conflict = filename(), missing = filename();
  const local = new Map([copy, same, conflict, filename()].map(key => [key, sha256]));
  expect(planLogos({
    references: [copy, copy, same, conflict, missing].map(url),
    gridfs: [{ filename: same, sha256 }, { filename: conflict, sha256: "b".repeat(64) }],
  }, local)).toEqual({ copy: 1, identical: 1, conflict: 1, missingLocal: 1, unreferencedLocal: 1 });
});

it("rejects ambiguous GridFS filenames and invalid logo paths", () => {
  const entry = { filename: filename(), sha256 };
  expect(() => planLogos({ references: [], gridfs: [entry, entry] }, new Map())).toThrow();
  expect(() => planLogos({ references: [url("../invalid.png")], gridfs: [] }, new Map())).toThrow();
});
