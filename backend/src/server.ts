import { Enquiry } from "./modules/enquiries/model.js";
import { Activity } from "./modules/activity/model.js";
import { Notification } from "./modules/notifications/model.js";
import { startReconciliation } from "./modules/notifications/reconcile.js";
import { PromptEvent } from "./modules/inventory/event.js";
import { ensureImportIndexes } from "./modules/imports/models.js";
import { Client } from "./modules/clients/model.js";
import { ensureAuthIndexes } from "./modules/auth/models.js";
import { once } from "node:events";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { serverSchema } from "./config/env.js";
import { startupError } from "./config/startup-error.js";
import { logger } from "./config/logger.js";

async function start() {
  dotenv.config({ quiet: true });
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
  let stopReconciliation: (() => Promise<void>) | undefined;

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
      await stopReconciliation?.();
      await disconnectDatabase();
    } catch {
      logger.error("Database disconnect failed");
      process.exitCode = 1;
    }
  }

  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  let stage = "database";
  try {
    await connectDatabase(config.MONGODB_URI, config.NODE_ENV);
    stage = "indexes";
    await Promise.all([
      ensureAuthIndexes(), Client.createIndexes(), ensureImportIndexes(), PromptEvent.createIndexes(),
      Notification.createIndexes(), Activity.createIndexes(), Enquiry.createIndexes(),
    ]);
    if (stopping) return;
    stage = "listen";
    server.listen(config.PORT);
    await once(server, "listening");
    if (stopping) return;
    stage = "reconciliation";
    stopReconciliation = startReconciliation();
    logger.info({ port: config.PORT }, "Server listening");
  } catch (error) {
    logger.fatal({ stage, port: config.PORT, error: startupError(error) }, "Server startup failed");
    process.exitCode = 1;
    await shutdown();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  start().catch(error => {
    logger.fatal({ error: startupError(error) }, "Server initialization failed");
    process.exitCode = 1;
  });
}
