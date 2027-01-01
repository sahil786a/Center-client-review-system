import { z } from "zod";
import { logoKey } from "../../src/providers/storage/logos.js";

const prefix = "/api/v1/assets/logos/";
const manifest = z.strictObject({
  references: z.array(z.string().refine(url => url.startsWith(prefix) && logoKey.test(url.slice(prefix.length)))),
  gridfs: z.array(z.strictObject({
    filename: z.string().regex(logoKey),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  })),
});

// Compare a trusted snapshot with local hashes without exposing asset identifiers.
export function planLogos(snapshot: unknown, local: ReadonlyMap<string, string>) {
  const { references, gridfs } = manifest.parse(snapshot);
  const expected = new Set(references.map(url => url.slice(prefix.length)));
  const stored = new Map(gridfs.map(row => [row.filename, row.sha256]));
  if (stored.size !== gridfs.length) throw new Error("Duplicate target filenames");
  const plan = { copy: 0, identical: 0, conflict: 0, missingLocal: 0, unreferencedLocal: 0 };
  for (const name of expected) {
    const digest = local.get(name);
    if (!digest) plan.missingLocal++;
    else if (!stored.has(name)) plan.copy++;
    else if (digest === stored.get(name)) plan.identical++;
    else plan.conflict++;
  }
  for (const name of local.keys()) if (!expected.has(name)) plan.unreferencedLocal++;
  return plan;
}
