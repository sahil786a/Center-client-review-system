import mongoose from "mongoose";

export async function connectDatabase(uri: string) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, autoIndex: false });
}

export function disconnectDatabase() {
  return mongoose.disconnect();
}

export function databaseReady() {
  return mongoose.connection.readyState === 1;
}
