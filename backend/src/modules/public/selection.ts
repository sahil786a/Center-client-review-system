import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError } from "../../shared/errors/api-error.js";
import type { markPromptUsed } from "../inventory/service.js";

const claims = z.strictObject({
  batchId: z.string().regex(/^[a-f0-9]{24}$/),
  epoch: z.int().nonnegative(),
  category: z.string().min(1),
  draftId: z.string().min(1),
  expiresAt: z.int(),
});

export function selectionTokens(secret: string) {
  const key = hkdfSync("sha256", secret, "", "ccrs/public-prompt-use/v1", 32);

  // The public handle is random. Bind both route parameters to the encrypted
  // selection so neither the route nor the inventory reference can be swapped.
  function issue(publicId: string, selection: Parameters<typeof markPromptUsed>[1]) {
    const promptId = randomUUID();
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(Buffer.from(publicId + ":" + promptId));
    const payload = JSON.stringify({ ...selection, expiresAt: Date.now() + 300_000 });
    const ciphertext = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
    const usageToken = Buffer.concat([iv, ciphertext, cipher.getAuthTag()]).toString("base64url");
    return { promptId, usageToken };
  }

  function verify(publicId: string, promptId: string, token: string) {
    try {
      const bytes = Buffer.from(token, "base64url");
      if (bytes.length <= 28 || bytes.toString("base64url") !== token) throw new Error();
      const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
      cipher.setAAD(Buffer.from(publicId + ":" + promptId));
      cipher.setAuthTag(bytes.subarray(-16));
      const plain = Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]);
      const { expiresAt, ...selection } = claims.parse(JSON.parse(plain.toString("utf8")));
      if (expiresAt <= Date.now()) throw new Error();
      return selection;
    } catch {
      throw new ApiError(403, "INVALID_SELECTION", "Select a prompt again");
    }
  }
  return { issue, verify };
}
