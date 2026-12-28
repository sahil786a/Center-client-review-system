import { expect, it } from "vitest";
import { readJson } from "../../src/modules/imports/json.js";

it("rejects invalid JSON syntax, invalid UTF-8 and deeply nested input", () => {
  for (const input of [Buffer.from("{"), Buffer.from([34, 255, 34]), Buffer.from("[".repeat(20) + "]".repeat(20))]) {
    expect(() => readJson(input)).toThrow();
  }
});

it("rejects nested MongoDB operators and prototype keys", () => {
  for (const key of ["$gt", "a.b", "constructor", "prototype", "__proto__"]) {
    expect(() => readJson(Buffer.from(JSON.stringify([{ [key]: 1 }])))).toThrow("Unsafe JSON key");
  }
});
