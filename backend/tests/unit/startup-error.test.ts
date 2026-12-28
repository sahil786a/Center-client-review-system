import { once } from "node:events";
import { createServer } from "node:http";
import { expect, it } from "vitest";
import { startupError } from "../../src/config/startup-error.js";

it("identifies a real port collision and permits the same port after shutdown", async () => {
  const owner = createServer();
  const candidate = createServer();
  const host = "127.0.0.1";
  owner.listen(0, host);
  await once(owner, "listening");
  try {
    const address = owner.address();
    if (!address || typeof address === "string") throw new Error("Expected a TCP port");
    candidate.listen(address.port, host);
    const [error] = await once(candidate, "error");
    const diagnostic = startupError(error);
    expect(diagnostic).toMatchObject({ name: "Error", code: "EADDRINUSE",
      message: expect.stringContaining("address already in use") });
    expect(diagnostic.stack.some(frame => frame.startsWith("node:net:"))).toBe(true);
    owner.close();
    await once(owner, "close");
    candidate.listen(address.port, host);
    await once(candidate, "listening");
    expect(candidate.listening).toBe(true);
  } finally {
    if (owner.listening) owner.close();
    if (candidate.listening) candidate.close();
  }
});

it("never logs database credentials, causes, duplicate values or absolute paths", () => {
  const error = Object.assign(new Error("mongodb://private:secret@example.invalid/db"), {
    name: "MongoServerError", code: 11000, cause: new Error("secret"), keyValue: { email: "private" },
  });
  error.stack += "\n    at start (/private/secret/server.ts:52:9)";
  const diagnostic = startupError(error);
  expect(diagnostic).toMatchObject({ name: "MongoServerError", code: 11000 });
  expect(diagnostic.stack).toContain("server.ts:52:9");
  expect(JSON.stringify(diagnostic)).not.toMatch(/private|secret|mongodb:|example.invalid/);
});
