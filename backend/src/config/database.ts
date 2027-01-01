import mongoose from "mongoose";
import type { AuthConfig } from "./env.js";

const nonProductionTargets = new Set(["ccrs_development", "ccrs_loadtest", "ccrs_predeploy_test", "test", "admin", "config", "local"]);

export async function connectDatabase(uri: string, environment: AuthConfig["NODE_ENV"]) {
  // Defer all schema writes until the driver has resolved the database name.
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, autoIndex: false, autoCreate: false });
  const name = mongoose.connection.name;
  if (!name || name.toLowerCase() === "hotel_review_management" ||
      (environment === "development" && name !== "ccrs_development") ||
      (environment === "production" && nonProductionTargets.has(name.toLowerCase()))) {
    await mongoose.disconnect();
    throw new Error("Database isolation check failed");
  }
}

export function disconnectDatabase() {
  return mongoose.disconnect();
}

export function databaseReady() {
  return mongoose.connection.readyState === 1;
}
