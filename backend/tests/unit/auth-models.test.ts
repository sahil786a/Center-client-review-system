import { expect, it } from "vitest";
import { Admin, Session } from "../../src/modules/auth/models.js";

it("restricts admin identity and declares private hashes and cleanup indexes", async () => {
  const admin = new Admin({ _id: "other", email: "other@example.test", passwordHash: "hidden" });
  await expect(admin.validate()).rejects.toHaveProperty("errors._id");
  expect(Admin.schema.path("passwordHash").options.select).toBe(false);
  expect(Session.schema.path("refreshHash").options.select).toBe(false);
  expect(Admin.schema.indexes()).toContainEqual([{ email: 1 }, expect.objectContaining({ unique: true })]);
  expect(Session.schema.indexes()).toContainEqual([{ expiresAt: 1 },
    expect.objectContaining({ expireAfterSeconds: 0 })]);
});
