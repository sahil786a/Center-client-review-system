// Local files only. No database, writes, asset names or client identifiers.
import { createHash } from "node:crypto";
import { planLogos } from "./logos/plan.ts";
import { readdir, readFile } from "node:fs/promises";
import { localLogos, logoKey } from "../src/providers/storage/logos.ts";
import { sanitizePng } from "../src/modules/clients/png.ts";

const local = new Map();
if (process.argv.length > 3) throw new Error("Expected at most one offline manifest path");
const storage = localLogos();
const report = { candidates: 0, bytes: 0, ignored: 0, invalid: 0, overResponseLimit: 0 };
for (const file of await readdir("uploads/logos", { withFileTypes: true })) {
  if (!file.isFile() || !logoKey.test(file.name)) {
    report.ignored++;
    continue;
  }
  try {
    const data = await storage.get(file.name);
    sanitizePng(data);
    local.set(file.name, createHash("sha256").update(data).digest("hex"));
    report.bytes += data.length;
    report.candidates++;
    if (data.length > 4_500_000) report.overResponseLimit++;
  } catch {
    report.invalid++;
  }
}
let plan;
if (process.argv[2]) {
  try {
    plan = planLogos(JSON.parse(await readFile(process.argv[2], "utf8")), local);
  } catch {
    console.error("Cannot verify logo manifest. Check format and duplicate target filenames.");
    process.exitCode = 1;
  }
}
console.log(JSON.stringify({ ...report, plan: plan ?? null }));
if (report.invalid || plan?.conflict || plan?.missingLocal) process.exitCode = 1;
