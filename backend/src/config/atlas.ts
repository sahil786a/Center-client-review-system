import mongoose from "mongoose";

const database = "ccrs_development";

// Only the Vercel production entry may opt into this existing Atlas target.
export function approvedAtlasUri(uri: string, approvedHost: string) {
  const url = new URL(uri);
  const allowed = new Set(["retryWrites", "w", "authSource", "appName", "retryReads"]);
  if (!/^mongodb\+srv:\/\/[^/?#\s]+\/ccrs_development(?:\?[^#\s]*)?$/.test(uri) ||
      url.protocol !== "mongodb+srv:" || !url.username || !url.password ||
      !/^[a-z0-9.-]+\.mongodb\.net$/.test(approvedHost) || url.host !== approvedHost ||
      url.pathname !== "/" + database || url.hash ||
      [...url.searchParams.keys()].some(key => !allowed.has(key))) {
    throw new Error("Unapproved Atlas target");
  }
  const client = new mongoose.mongo.MongoClient(uri);
  if (client.db().databaseName !== database || client.options.srvHost !== approvedHost)
    throw new Error("Atlas target mismatch");
  return uri;
}

export async function connectApprovedAtlas(uri: string, host: string) {
  await mongoose.connect(approvedAtlasUri(uri, host), {
    dbName: database, autoIndex: false, autoCreate: false, tls: true,
    maxPoolSize: 5, minPoolSize: 0, maxIdleTimeMS: 60_000,
    serverSelectionTimeoutMS: 10_000, waitQueueTimeoutMS: 10_000,
  });
  if (mongoose.connection.name !== database) {
    await mongoose.disconnect();
    throw new Error("Database isolation check failed");
  }
}
