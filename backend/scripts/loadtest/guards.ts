import { execFile } from "node:child_process";
import { statfs } from "node:fs/promises";
import { cpus, totalmem } from "node:os";
import { setTimeout as pause } from "node:timers/promises";
import { promisify } from "node:util";
import mongoose from "mongoose";

export const database = "ccrs_loadtest";
export const stages = [
  { clients: 10, users: 5 }, { clients: 50, users: 10 }, { clients: 100, users: 25 },
  { clients: 200, users: 50 }, { clients: 300, users: 100 },
] as const;

export class Stop extends Error {}
export function requireSafe(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Stop(reason);
}

export function target(env: NodeJS.ProcessEnv) {
  const uri = env.LOADTEST_MONGODB_URI;
  requireSafe(env.NODE_ENV === "test" && uri &&
    /^mongodb:\/\/(?:[^\s@/?#]+@)?127\.0\.0\.1:27017\/ccrs_loadtest\?replicaSet=rs0$/.test(uri),
  "Requires test mode and the dedicated IPv4 loopback rs0 URI");
  // Do not follow any advertised secondary or allow caller-supplied pool settings.
  return uri + "&directConnection=true&monitorCommands=true&maxPoolSize=10&minPoolSize=0&waitQueueTimeoutMS=5000";
}

export async function replica() {
  const db = mongoose.connection.db;
  requireSafe(db?.databaseName === database && mongoose.connection.name === database, "Database mismatch");
  const hello = await db.command({ hello: 1 });
  requireSafe(hello.setName === "rs0" && hello.isWritablePrimary && hello.hosts?.length === 1 &&
    /^(localhost|127\.0\.0\.1):27017$/.test(hello.hosts[0]) && !hello.passives?.length &&
    !hello.arbiters?.length && hello.logicalSessionTimeoutMinutes, "Expected local single-node primary");
  await mongoose.connection.transaction(async session => {
    await db.collection("clients").findOne({}, { session });
  }, { readConcern: { level: "snapshot" } });
}

const exec = promisify(execFile);
const mib = 1024 ** 2;
export async function sample() {
  const db = mongoose.connection.db!;
  const [vm, memory, status, kernel, usage] = await Promise.all([
    exec("/usr/bin/vm_stat"), exec("/usr/bin/memory_pressure", ["-Q"]), db.admin().serverStatus(),
    exec("/usr/sbin/sysctl", ["-n", "kern.memorystatus_vm_pressure_level"]),
    exec("/usr/sbin/sysctl", ["-n", "vm.swapusage"]),
  ]);
  const cpu = cpus().reduce((v, c) => ({
    total: v.total + Object.values(c.times).reduce((a, b) => a + b, 0),
    idle: v.idle + c.times.idle,
  }), { total: 0, idle: 0 });
  const pageSize = Number(vm.stdout.match(/page size of (\d+) bytes/)?.[1]);
  const swap = Number(vm.stdout.match(/Swapouts:\s*(\d+)/)?.[1]) * pageSize / mib;
  const free = Number(memory.stdout.match(/free percentage:\s*(\d+)%/)?.[1]);
  const usedMiB = Number(usage.stdout.match(/used\s*=\s*([0-9.]+)M/)?.[1]);
  requireSafe(kernel.stdout.trim() === "1" && Number.isFinite(usedMiB), "macOS VM pressure");
  requireSafe(Number.isFinite(swap) && free >= 15 && status.connections.available >= 24 &&
    status.connections.current < 0.8 * (status.connections.available + status.connections.current),
    "Memory pressure or connection headroom");
  return { time: performance.now(), cpu, swap, usedMiB, free, connections: Number(status.connections.current),
    mongoMiB: Number(status.mem.resident) };
}

export function pressure(a: Awaited<ReturnType<typeof sample>>, b: typeof a) {
  const busy = 100 * (1 - (b.cpu.idle - a.cpu.idle) / (b.cpu.total - a.cpu.total));
  const swapMiBs = (b.swap - a.swap) * 1000 / (b.time - a.time);
  requireSafe(Number.isFinite(busy) && Number.isFinite(swapMiBs), "Missing host metrics");
  return { busy, swapMiBs, growthMiBs: (b.usedMiB - a.usedMiB) * 1000 / (b.time - a.time) };
}

export function checkCapacity(freeMiB: number, stage: number, busy: number, growthMiBs: number) {
  requireSafe(freeMiB >= 4096 + stages[stage - 1]!.clients * 4, "Disk reserve");
  requireSafe(busy < 75 && growthMiBs < 8, "Host busy or actively paging");
}

export async function preflight(stage: number) {
  await replica();
  const opts = await mongoose.connection.db!.admin().command({ getCmdLineOpts: 1 });
  const fs = await statfs(opts.parsed.storage?.dbPath ?? "/data/db");
  const freeMiB = Math.floor(fs.bavail * fs.bsize / mib);
  // Sample current utilisation rather than inferring free CPU from macOS load averages.
  for (let i = 0; i < 6; i++) {
    const a = await sample();
    await pause(4000);
    const b = await sample();
    const { busy, swapMiBs, growthMiBs } = pressure(a, b);
    console.log(JSON.stringify({ stage, freeMiB, ramMiB: totalmem() / mib, freePercent: b.free,
      busy, swapMiBs, growthMiBs, connections: b.connections, mongoMiB: b.mongoMiB }));
    if (busy < 75 && growthMiBs < 8 || i === 5) {
      checkCapacity(freeMiB, stage, busy, growthMiBs);
      return b;
    }
  }
  throw new Stop("Host not ready");
}
