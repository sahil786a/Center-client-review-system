import { randomUUID } from "node:crypto";
import { Readable, Writable } from "node:stream";
import { expect, it, vi } from "vitest";
import { gridLogos } from "../../src/providers/storage/gridfs.js";

const files = new Map<string, Buffer>();
vi.mock("mongoose", () => ({
  default: {
    connection: { db: {} },
    mongo: {
      GridFSBucket: class {
        openUploadStream(name: string) {
          return new Writable({
            write(chunk, _encoding, done) {
              files.set(name, Buffer.from(chunk));
              done();
            },
          });
        }
        find({ filename }: { filename: string }) {
          return { limit: () => ({ next: async () => files.has(filename) ? { _id: filename } : null }) };
        }
        openDownloadStream(id: string) { return Readable.from([files.get(id)]); }
        async delete(id: string) { files.delete(id); }
      },
    },
  },
}));

it("streams the original bytes and scopes GridFS removal to the replaced key", async () => {
  const old = randomUUID() + ".png", current = randomUUID() + ".png";
  const data = Buffer.from("synthetic storage fixture");
  await gridLogos.put(old, data);
  await gridLogos.put(current, data);
  await gridLogos.remove(old);
  await expect(gridLogos.get(old)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await gridLogos.get(current)).toEqual(data);
  await expect(gridLogos.remove("../" + current)).rejects.toThrow("Invalid logo key");
  await gridLogos.remove(current);
  expect(files.size).toBe(0);
});
