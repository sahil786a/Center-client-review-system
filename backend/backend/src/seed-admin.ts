import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { envSchema } from "./config/env.js";
import { logger } from "./config/logger.js";
import { seedAdmin } from "./modules/auth/seed.js";

async function run() {
  dotenv.config({ path: "backend/.env", quiet: true });
  const config = envSchema.parse(process.env);
  try {
    await connectDatabase(config.MONGODB_URI);
    await seedAdmin(process.env);
    logger.info("Super Admin seed completed");
  } finally {
    await disconnectDatabase();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run().catch(() => {
    logger.error("Super Admin seed failed. Check seed settings and database access.");
    process.exitCode = 1;
  });
}
