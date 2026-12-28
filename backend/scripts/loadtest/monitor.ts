import mongoose from "mongoose";
import { cpus, totalmem } from "node:os";
import { verifiedDb } from "./fixtures.js";
import { pressure, sample, requireSafe } from "./guards.js";

export function monitor(initial: Awaited<ReturnType<typeof sample>>) {
  const client = mongoose.connection.getClient();
  requireSafe(client.options.monitorCommands, "Driver command monitoring disabled");
  let checkedOut = 0, peak = 0, waitsFailed = 0, commands = 0, commandMs = 0;
  let peakRss = 0, peakCpu = 0, hot = 0;
  const startRss = process.memoryUsage.rss();
  let last = performance.now(), cpu = process.cpuUsage();
  let previous = initial, high = 0, sampling = false, unsafe: unknown;
  const readings: { busy: number; swapMiBs: number; free: number; mongo: number; connections: number }[] = [];
  const timer = setInterval(async () => {
    if (sampling || unsafe) return;
    sampling = true;
    try {
      const current = await sample();
      const delta = pressure(previous, current);
      previous = current;
      readings.push({ ...delta, free: current.free, mongo: current.mongoMiB, connections: current.connections });
      high = delta.busy >= 90 || delta.growthMiBs >= 16 || delta.swapMiBs >= 128 ? high + 1 : 0;
      requireSafe(high < 2 && current.usedMiB - initial.usedMiB < 512, "Sustained host CPU or swap pressure");
    } catch (error) { unsafe = error; }
    finally { sampling = false; }
  }, 2000);
  const pending = new Map<number, Record<string, any>>();
  const slow = new Map<string, { ms: number; query: Record<string, any> }>();
  const start = (e: mongoose.mongo.CommandStartedEvent) => {
    if (["find", "aggregate"].includes(e.commandName)) pending.set(e.requestId, e.command);
  };
  const finish = (e: mongoose.mongo.CommandSucceededEvent) => {
    commands++;
    commandMs += e.duration;
    const query = pending.get(e.requestId);
    pending.delete(e.requestId);
    if (!query) return;
    const scope = query.pipeline?.some((s: any) => s.$lookup)
      ? (query.pipeline[0].$match.status === "ACTIVE" ? ":alerts" : ":summary") : "";
    const key = e.commandName + ":" + (query.find ?? query.aggregate) + scope;
    if (e.duration > (slow.get(key)?.ms ?? -1)) slow.set(key, { ms: e.duration, query });
  };
  const failed = (e: mongoose.mongo.CommandFailedEvent) => pending.delete(e.requestId);
  const checkout = () => { peak = Math.max(peak, ++checkedOut); };
  const release = () => { checkedOut--; };
  const timeout = () => { waitsFailed++; };
  client.on("commandStarted", start).on("commandSucceeded", finish).on("commandFailed", failed)
    .on("connectionCheckedOut", checkout).on("connectionCheckedIn", release).on("connectionCheckOutFailed", timeout);

  function guard(force = false) {
    const now = performance.now();
    const elapsed = now - last;
    if (elapsed < 1000 && !force) return;
    if (unsafe) throw unsafe;
    requireSafe(now - previous.time < 10000, "Resource monitor stalled");
    const rss = process.memoryUsage.rss();
    peakRss = Math.max(peakRss, rss);
    const diff = process.cpuUsage(cpu);
    const percent = (diff.user + diff.system) / (Math.max(1, elapsed) * 10);
    peakCpu = Math.max(peakCpu, percent);
    hot = percent >= 90 * cpus().length ? hot + 1 : 0;
    cpu = process.cpuUsage();
    last = now;
    requireSafe(hot < 3 && rss < Math.min(totalmem() / 3, 1024 ** 3) &&
      rss - startRss < 512 * 1024 ** 2 && waitsFailed === 0, "Process or pool safety stop");
  }

  function finishStage() {
    clearInterval(timer);
    client.off("commandStarted", start).off("commandSucceeded", finish).off("commandFailed", failed)
      .off("connectionCheckedOut", checkout).off("connectionCheckedIn", release).off("connectionCheckOutFailed", timeout);
    const endRss = process.memoryUsage.rss();
    console.log(JSON.stringify({ startRss, peakRss, endRss, peakCpu,
      meanHostBusy: readings.reduce((n, r) => n + r.busy, 0) / Math.max(1, readings.length),
      peakHostBusy: Math.max(...readings.map(r => r.busy)), minFreePercent: Math.min(...readings.map(r => r.free)),
      peakMongoMiB: Math.max(...readings.map(r => r.mongo)), peakConnections: Math.max(...readings.map(r => r.connections)),
      netSwapMiB: previous.usedMiB - initial.usedMiB, peakSwapMiBs: Math.max(...readings.map(r => r.swapMiBs)),
      poolPeak: peak, waitsFailed, commands, meanCommandMs: commandMs / Math.max(commands, 1) }));
    return !unsafe && readings.length > 0 && endRss - startRss < 256 * 1024 ** 2 && waitsFailed === 0;
  }

  async function plans(dashboardOnly = false) {
    for (const [name, { query, ms }] of slow) {
      if (dashboardOnly && !query.pipeline?.some((s: any) => s.$lookup)) continue;
      if (unsafe) throw unsafe;
      const keys = ["find", "aggregate", "pipeline", "sort", "skip", "limit", "projection", "filter", "cursor", "hint"];
      const explain = Object.fromEntries(Object.entries(query).filter(([k]) => keys.includes(k)));
      const result = await verifiedDb().command({ explain, verbosity: "executionStats", maxTimeMS: 5000 });
      const planner = result.queryPlanner ?? result.stages?.[0]?.$cursor?.queryPlanner;
      const stats = result.executionStats ?? result.stages?.[0]?.$cursor?.executionStats;
      const joins = result.stages?.filter((s: any) => s.$lookup).map((s: any) =>
        ({ from: s.$lookup.from, indexes: s.indexesUsed, scans: s.collectionScans, docs: s.totalDocsExamined }));
      const plan = JSON.stringify(planner?.winningPlan ?? {});
      console.log(JSON.stringify({ name, explainMs: stats?.executionTimeMillis, slowestMs: ms, docs: stats?.totalDocsExamined, keys: stats?.totalKeysExamined, joins, planAvailable: !!planner,
        collectionScan: plan.includes("COLLSCAN"), blockingSort: plan.includes('"SORT"'),
        indexes: [...new Set([...plan.matchAll(/"indexName":"([^"]+)"/g)].map(match => match[1]))] }));
    }
  }
  return { guard, finishStage, plans };
}
