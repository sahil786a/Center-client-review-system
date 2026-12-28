import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { Client } from "../../src/modules/clients/model.js";
import { Admin, ADMIN_ID, Session } from "../../src/modules/auth/models.js";
import { replaceInventory } from "../../src/modules/imports/replace.js";
import { validateImport } from "../../src/modules/imports/validation.js";
import { record } from "../../src/modules/activity/record.js";
import { database, requireSafe } from "./guards.js";

export function verifiedDb() {
  const db = mongoose.connection.db;
  requireSafe(db && db.databaseName === database && mongoose.connection.name === database, "Database mismatch");
  return db;
}

export function owner(run: string) {
  return "load-" + z.uuidv4().parse(run);
}

export function fixture(number: number) {
  const ref = "LT-" + number;
  const category = "visit_" + number;
  const importedUsed = number % 10 === 0 ? 920 : 0;
  const drafts = Array.from({ length: 1000 }, (_, i) => ({
    draftId: ref + "-" + i, language: "english", category, isUsed: i < importedUsed,
    text: ref + " prompt " + i + " — Describe your own experience during your visit.",
    keywords: ["visit"],
  }));
  return { ref, category, importedUsed, data: { categories: [category], totalDrafts: drafts.length, drafts } };
}

export type Tenant = { id: string; publicId: string; ref: string; category: string; importedUsed: number; batch: string };

export async function seed(run: string, tenants: Tenant[], size: number, guard: () => void) {
  // One import batch at a time, using the production validation and transactional bulk writes.
  while (tenants.length < size) {
    guard();
    verifiedDb();
    const { ref, category, importedUsed, data } = fixture(tenants.length + 1);
    const { inventory, preview } = validateImport(Buffer.from(JSON.stringify(data)));
    requireSafe(preview.valid && inventory.records.length === 1000, "Invalid synthetic inventory");
    const by = () => ({ actorId: ADMIN_ID, requestId: randomUUID() });
    const client = await mongoose.connection.transaction(async session => {
      const row = new Client({ ownerName: owner(run), clientId: ref, businessName: ref, slug: ref.toLowerCase(),
        publicId: randomUUID(), googleReviewUrl: "https://g.page/r/LoadTest/review" });
      await row.save({ session });
      await record(session, row._id, by(), "CLIENT_CREATED");
      return row;
    });
    const result = await replaceInventory(client, inventory, by());
    tenants.push({ id: String(client._id), publicId: client.publicId, ref, category, importedUsed, batch: String(result.batchId) });
  }
}

export async function cleanup(run: string, sessionId?: string) {
  const marker = owner(run);
  const db = verifiedDb();
  const admin = { _id: ADMIN_ID, email: marker + "@example.org" } as const;
  if (sessionId && await Admin.exists(admin)) {
    await Session.deleteOne({ _id: z.uuidv4().parse(sessionId), adminId: ADMIN_ID });
  }
  // Keep the client marker until its dependent rows are removed, including after interruption.
  const clients = db.collection("clients");
  const filter = { ownerName: marker, clientId: /^LT-[1-9][0-9]*$/ };
  for await (const row of clients.find(filter, { projection: { _id: 1 } })) {
    verifiedDb();
    for (const name of ["prompt_events", "notifications", "activity_logs", "review_drafts", "categories", "import_batches"]) {
      await db.collection(name).deleteMany({ clientId: row._id });
    }
    await clients.deleteOne({ ...filter, _id: row._id });
  }
  await Admin.deleteOne(admin);
  requireSafe(!await clients.findOne(filter) && !await Admin.exists(admin), "Cleanup incomplete");
}
