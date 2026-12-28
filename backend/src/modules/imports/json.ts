import { ApiError } from "../../shared/errors/api-error.js";

export function readJson(data: Buffer): unknown {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data));
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Expected valid UTF-8 JSON");
  }

  function inspect(node: unknown, depth: number) {
    if (!node || typeof node !== "object") return;
    if (depth > 8) throw new ApiError(400, "INVALID_IMPORT", "JSON nesting limit exceeded");
    if (Array.isArray(node)) {
      for (const item of node) inspect(item, depth + 1);
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (/[.$\0]/.test(key) || ["__proto__", "constructor", "prototype"].includes(key)) {
        throw new ApiError(400, "UNSAFE_KEY", "Unsafe JSON key");
      }
      inspect(child, depth + 1);
    }
  }

  inspect(value, 0);
  return value;
}
