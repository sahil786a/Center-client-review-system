import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { expect, it } from "vitest";
import { confirmReplacement, previewDigest } from "../../src/modules/imports/confirmation.js";

it("requires confirmation bound to the tenant, exact file and current inventory", () => {
  const secret = randomUUID();
  const file = Buffer.from("preview");
  const target = { _id: new Types.ObjectId() };
  const digest = previewDigest(secret, target, file);
  expect(() => confirmReplacement(undefined, digest, digest)).toThrow();
  expect(() => confirmReplacement("REPLACE", digest, digest)).not.toThrow();
  for (const other of [
    previewDigest(secret, { _id: new Types.ObjectId() }, file),
    previewDigest(secret, target, Buffer.from("changed")),
    previewDigest(secret, { ...target, activeImportBatchId: new Types.ObjectId() }, file),
  ]) {
    expect(() => confirmReplacement("REPLACE", digest, other)).toThrow();
  }
});
