import bcrypt from "bcryptjs";
import { ADMIN_ID, Admin, ensureAuthIndexes } from "./models.js";
import { seedCredentials } from "./validation.js";

export async function seedAdmin(env: NodeJS.ProcessEnv) {
  const { email, password } = seedCredentials.parse({
    email: env.SUPER_ADMIN_EMAIL, password: env.SUPER_ADMIN_PASSWORD,
  });
  await ensureAuthIndexes();
  const passwordHash = await bcrypt.hash(password, 12);
  await Admin.updateOne({ _id: ADMIN_ID }, {
    $setOnInsert: { email, passwordHash, role: "SUPER_ADMIN", createdAt: new Date() },
  }, { upsert: true, timestamps: false });
}
