import { setTimeout as pause } from "node:timers/promises";
import { requireSafe } from "./guards.js";
import type { Tenant } from "./fixtures.js";

export type Api = (path: string, body?: object) => Promise<{ status: number; data: any }>;
const routes = ["profile", "categories", "prompts", "use", "list", "detail", "summary",
  "activity", "alerts", "notifications", "history"] as const;
type Route = typeof routes[number];
type Sample = { route: Route; ms: number; status: number };

export function stats(samples: Sample[]) {
  const durations = samples.filter(x => x.status >= 200 && x.status < 300).map(x => x.ms).sort((a, b) => a - b);
  const percentile = (p: number) => durations[Math.ceil(durations.length * p) - 1] ?? null;
  const status: Record<number, number> = {};
  for (const row of samples) status[row.status] = (status[row.status] ?? 0) + 1;
  return { requests: samples.length, successful: durations.length, status, limited: status[429] ?? 0,
    serverErrors: samples.filter(s => s.status >= 500).length,
    median: percentile(0.5), p95: percentile(0.95), p99: percentile(0.99) };
}

export async function traffic(api: Api, tenants: Tenant[], users: number, guard: () => void) {
  const samples: Sample[] = [];
  const start = performance.now();
  const writes = new Map<string, number>();
  let failure: unknown;
  let next = 0;
  const owned = new Map(tenants.map(t => [t.id, t.ref]));
  async function call(route: Route, path: string, body?: object) {
    const before = performance.now();
    const { status, data } = await api(path, body);
    samples.push({ route, status, ms: performance.now() - before });
    if (status === 429) return;
    requireSafe(status === (route === "use" ? 204 : 200), "Unexpected HTTP status");
    return status === 204 ? true : data;
  }
  async function step(i: number) {
    const t = tenants[(i * 7 + Math.floor(i / 10)) % tenants.length]!;
    const pub = "/public/clients/" + t.publicId;
    const admin = "/admin/clients/" + t.id;
    const same = (value: boolean) => requireSafe(value, "Tenant response mismatch");
    const route = routes.filter(r => r !== "use")[i % 10]!;
    switch (route) {
      case "profile": {
        const r = await call(route, pub);
        if (r) same(r.businessName === t.ref && !r.ownerName && !r.clientId);
        break;
      }
      case "categories": {
        const r = await call(route, pub + "/categories");
        if (r) same(r.categories.length === 1 && r.categories[0].categoryId === t.category);
        break;
      }
      case "prompts": {
        const r = await call(route, pub + "/prompts?category=" + t.category);
        if (!r) break;
        same(r.prompts.length > 0 && r.prompts.every((p: { text: string }) => p.text.startsWith(t.ref + " ")));
        const p = r.prompts[0];
        if (failure) break;
        const accepted = await call("use", pub + "/prompts/" + p.promptId + "/use", { usageToken: p.usageToken });
        if (accepted) writes.set(t.id, (writes.get(t.id) ?? 0) + 1);
        break;
      }
      case "list": {
        const r = await call(route, "/admin/clients?limit=20");
        if (r) same(r.clients.every((c: { id: string; clientId: string }) => owned.get(c.id) === c.clientId));
        break;
      }
      case "detail": {
        const r = await call(route, admin);
        if (r) same(r.client.id === t.id && r.client.publicId === t.publicId && r.client.inventory.batchId === t.batch);
        break;
      }
      case "history": {
        const r = await call(route, admin + "/activity");
        if (r) same(r.activities.length === 2 && r.activities.some((a: { metadata: { batchId?: string } }) =>
          a.metadata.batchId === t.batch));
        break;
      }
      case "summary": await call(route, "/admin/dashboard/summary"); break;
      case "activity": await call(route, "/admin/dashboard/activity"); break;
      case "alerts": await call(route, "/admin/dashboard/inventory-alerts"); break;
      case "notifications": await call(route, "/admin/notifications"); break;
    }
  }

  const worker = async () => {
    try {
      while (!failure && performance.now() - start < 60_000) {
        guard();
        await step(next++);
        await pause(1000);
      }
    } catch (error) { failure = error; }
  };
  await Promise.all(Array.from({ length: users }, worker));
  const seconds = (performance.now() - start) / 1000;
  const perRoute = routes.map(route => ({ route, ...stats(samples.filter(s => s.route === route)) }));
  console.log(JSON.stringify({ users, seconds, rps: samples.length / seconds, ...stats(samples), perRoute }));
  if (failure) return { writes, stable: false, failure };
  requireSafe(perRoute.every(r => r.successful > 0), "Missing successful endpoint samples");
  return { writes, stable: perRoute.every(r => r.route === "use" || (r.p95 ?? Infinity) < 500) };
}
