import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { createApp } from "../../src/app.js";
import { connectDatabase, disconnectDatabase } from "../../src/config/database.js";
import { seedAdmin } from "../../src/modules/auth/seed.js";
import { cleanup, owner, seed, verifiedDb, type Tenant } from "./fixtures.js";
import { preflight, replica, requireSafe, stages, Stop, target } from "./guards.js";
import { monitor } from "./monitor.js";
import { traffic, type Api } from "./traffic.js";
import { verify } from "./verify.js";

async function main() {
  const [action, arg, sid] = process.argv.slice(2);
  const uri = target(process.env);
  const max = Number(arg);
  requireSafe(action === "cleanup" || action === "run" && Number.isInteger(max) && max >= 1 && max <= stages.length,
    "Use run <highest stage 1-5> or cleanup <run UUID>");
  await connectDatabase(uri, "test");
  const db = verifiedDb();
  await replica();
  if (action === "cleanup") return cleanup(arg!, sid);
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    requireSafe(!await db.collection(name).findOne({}, { projection: { _id: 1 } }), "Requires empty isolated database");
  }
  const run = randomUUID();
  const email = owner(run) + "@example.org";
  const password = randomUUID();
  const origin = "https://loadtest.example";
  const app = createApp({ NODE_ENV: "test", CORS_ORIGIN: origin, PUBLIC_FRONTEND_URL: origin, JWT_SECRET: randomUUID() });
  let server: Server | undefined;
  let cookie = "", sessionId: string | undefined;
  console.log(JSON.stringify({ database: db.databaseName, run }));
  try {
    const initial = await preflight(1);
    for (const model of Object.values(mongoose.models)) await model.createIndexes();
    await seedAdmin({ SUPER_ADMIN_EMAIL: email, SUPER_ADMIN_PASSWORD: password });
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    requireSafe(address && typeof address === "object", "No loopback listener");
    const api: Api = async (path, body) => {
      const publicRead = path.startsWith("/public/");
      const response = await fetch("http://127.0.0.1:" + address.port + "/api/v1" + path, {
        method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(15000),
        headers: { Origin: origin, ...(publicRead ? {} : { Cookie: cookie, "X-CSRF-Protection": "1" }),
          ...(body && { "Content-Type": "application/json" }) },
        body: body ? JSON.stringify(body) : null,
      });
      if (path === "/auth/login" && response.ok) {
        cookie = response.headers.getSetCookie().map(s => s.split(";")[0]).join("; ");
        const token = cookie.split("; ").find(s => s.startsWith("access="))!;
        sessionId = jwt.decode(token.slice(7), { json: true })?.sid;
      }
      return { status: response.status, data: response.status === 204 ? null : await response.json() };
    };
    const tenants: Tenant[] = [];
    const writes = new Map<string, number>();
    for (const [i, { clients, users }] of stages.slice(0, max).entries()) {
      console.log(JSON.stringify({ stage: i + 1, clients, users }));
      const metrics = monitor(i === 0 && performance.now() - initial.time < 5000 ? initial : await preflight(i + 1));
      let stable = false;
      try {
        await seed(run, tenants, clients, metrics.guard);
        metrics.guard(true);
        requireSafe((await api("/auth/login", { email, password })).status === 204 && sessionId, "Login failed");
        await verify(api, tenants, writes);
        requireSafe((await api("/admin/dashboard/inventory-alerts")).status === 200, "Alert preflight");
        await metrics.plans(true);
        const result = await traffic(api, tenants, users, metrics.guard);
        for (const [id, n] of result.writes) writes.set(id, (writes.get(id) ?? 0) + n);
        if (result.failure) {
          // Stop traffic. Recheck headroom before post-stop consistency work.
          await preflight(i + 1);
          await verify(api, tenants, writes);
          throw result.failure;
        }
        metrics.guard(true);
        await verify(api, tenants, writes);
        requireSafe((await api("/auth/logout", {})).status === 204, "Logout failed");
        cookie = "";
        stable = result.stable;
      } finally {
        stable = metrics.finishStage() && stable;
      }
      await metrics.plans();
      requireSafe(stable, "Stage did not satisfy latency or resource targets");
    }
  } finally {
    if (server?.listening) await new Promise<void>(resolve => server!.close(() => resolve()));
    await replica();
    await cleanup(run, sessionId);
    for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
      requireSafe(!await db.collection(name).findOne({}, { projection: { _id: 1 } }), "Cleanup verification failed");
    }
    console.log("Synthetic cleanup completed");
  }
}

main().catch(error => {
  console.error(error.name, error.code, error.stack?.match(/loadtest\/\w+\.ts:\d+/)?.[0], error instanceof Stop ? error.message : "Load test stopped. Check isolated resources and cleanup.");
  process.exitCode = 1;
}).finally(() => disconnectDatabase());
