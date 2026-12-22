import { Client } from "./modules/clients/model.js";
import { ensureAuthIndexes } from "./modules/auth/models.js";
import { once } from "node:events";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { serverSchema } from "./config/env.js";
import { logger } from "./config/logger.js";

async function start() {
  dotenv.config({ path: "backend/.env", quiet: true });
  const result = serverSchema.safeParse(process.env);
  if (!result.success) {
    logger.fatal({ fields: result.error.issues.map(issue => issue.path.join(".")) },
      "Invalid environment");
    process.exitCode = 1;
    return;
  }

  const config = result.data;
  const server = createServer(createApp(config));
  let stopping = false;

  async function shutdown() {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => {
      logger.fatal("Shutdown timed out");
      process.exit(1);
    }, 15000);
    deadline.unref();

    if (server.listening) {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
    try {
      await disconnectDatabase();
    } catch {
      logger.error("Database disconnect failed");
      process.exitCode = 1;
    }
  }

  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  try {
    await connectDatabase(config.MONGODB_URI);
    await Promise.all([ensureAuthIndexes(), Client.createIndexes()]);
    if (stopping) return;
    server.listen(config.PORT);
    await once(server, "listening");
    logger.info({ port: config.PORT }, "Server listening");
  } catch {
    logger.fatal("Server startup failed");
    process.exitCode = 1;
    await shutdown();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  start().catch(() => {
    logger.fatal("Server initialization failed");
    process.exitCode = 1;
  });
}
