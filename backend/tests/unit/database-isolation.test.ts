import mongoose from "mongoose";
import { afterEach, expect, it, vi } from "vitest";
import { connectDatabase } from "../../src/config/database.js";

afterEach(() => { vi.restoreAllMocks(); });

it.each(["development", "test", "production"] as const)("blocks the legacy database in %s", async env => {
  const connect = vi.spyOn(mongoose, "connect").mockResolvedValue(mongoose);
  const disconnect = vi.spyOn(mongoose, "disconnect").mockResolvedValue(undefined);
  vi.spyOn(mongoose, "connection", "get").mockReturnValue({ name: "hotel_review_management" } as mongoose.Connection);
  await expect(connectDatabase("mongodb://localhost/ccrs_development", env)).rejects.toThrow("isolation");
  expect(connect).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ autoCreate: false, autoIndex: false }));
  expect(disconnect).toHaveBeenCalledOnce();
});

it("accepts only the dedicated effective database for development", async () => {
  vi.spyOn(mongoose, "connect").mockResolvedValue(mongoose);
  vi.spyOn(mongoose, "disconnect").mockResolvedValue(undefined);
  const connection = vi.spyOn(mongoose, "connection", "get");
  connection.mockReturnValue({ name: "test" } as mongoose.Connection);
  await expect(connectDatabase("mongodb://localhost", "development")).rejects.toThrow("isolation");
  connection.mockReturnValue({ name: "ccrs_development" } as mongoose.Connection);
  await expect(connectDatabase("mongodb://localhost/ccrs_development", "development")).resolves.toBeUndefined();
});
