// Configuration check only. Never load the application's .env or open a socket.
import mongoose from "mongoose";

const target = "ccrs_predeploy_test";
try {
  const uri = process.env.PREDEPLOY_MONGODB_URI;
  if (!uri || !/^mongodb(?:\+srv)?:\/\/[^/?#\s]+\/ccrs_predeploy_test(?:\?[^#\s]*)?$/.test(uri))
    throw new Error();
  const options = new URLSearchParams(uri.slice(uri.indexOf("?") + 1));
  if (Array.from(options.keys()).some(key => key.toLowerCase() === "dbname")) throw new Error();
  const client = new mongoose.mongo.MongoClient(uri);
  const { credentials } = client.options;
  if (client.db().databaseName !== target || !credentials?.username || !credentials.password)
    throw new Error();
  console.log("Dedicated target and credentials present. Connectivity and privileges NOT VERIFIED.");
} catch {
  console.error("Blocked. Supply PREDEPLOY_MONGODB_URI with dedicated credentials and exact /ccrs_predeploy_test path.");
  process.exitCode = 1;
}
