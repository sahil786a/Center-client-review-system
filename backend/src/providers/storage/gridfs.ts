import mongoose from "mongoose";
import { finished } from "node:stream/promises";
import { logoKey, type LogoStorage } from "./logos.js";

const bucketName = "ccrs_logos";

function bucket(key: string) {
  if (!logoKey.test(key)) throw new Error("Invalid logo key");
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db!, { bucketName });
}

export async function ensureLogoIndexes() {
  const db = mongoose.connection.db!;
  await db.collection(bucketName + ".files").createIndex({ filename: 1 }, { unique: true });
  await db.collection(bucketName + ".chunks").createIndex({ files_id: 1, n: 1 }, { unique: true });
}

async function openRead(key: string) {
  const store = bucket(key);
  const file = await store.find({ filename: key }).limit(1).next();
  if (!file) throw Object.assign(new Error("Missing logo"), { code: "ENOENT" });
  return store.openDownloadStream(file._id);
}

export const gridLogos: LogoStorage = {
  openRead,
  async put(key, data) {
    const stream = bucket(key).openUploadStream(key);
    const done = finished(stream);
    stream.end(data);
    await done;
  },
  async get(key) {
    const chunks: Buffer[] = [];
    for await (const chunk of await openRead(key)) chunks.push(chunk);
    return Buffer.concat(chunks);
  },
  async remove(key) {
    const store = bucket(key);
    const file = await store.find({ filename: key }).limit(1).next();
    if (file) await store.delete(file._id);
  },
};
