import { constants } from "node:fs";
import { mkdir, open, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";

export interface LogoStorage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  openRead?(key: string): Promise<import("node:stream").Readable>;
  remove(key: string): Promise<void>;
}

export const logoKey = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.png$/;

export function localLogos(root = resolve("uploads/logos")): LogoStorage {
  function path(key: string) {
    if (!logoKey.test(key)) throw new Error("Invalid logo key");
    return join(root, key);
  }

  return {
    async put(key, data) {
      await mkdir(root, { recursive: true, mode: 0o700 });
      const file = await open(path(key), "wx", 0o600);
      try {
        await file.writeFile(data);
      } catch (error) {
        await unlink(path(key)).catch(() => {});
        throw error;
      } finally {
        await file.close();
      }
    },
    async get(key) {
      const file = await open(path(key), constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        return await file.readFile();
      } finally {
        await file.close();
      }
    },
    async remove(key) {
      await unlink(path(key));
    },
  };
}
