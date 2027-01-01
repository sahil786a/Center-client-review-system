// Run from backend with a current local server and an idle development database:
// node --env-file=.env --import tsx scripts/verify-integration.mjs
import { fork } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual as equal } from "node:util";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import QRCode from "qrcode";
import { createApp } from "../src/app.ts";
import { serverSchema } from "../src/config/env.ts";
import { startReconciliation } from "../src/modules/notifications/reconcile.ts";
import { localLogos } from "../src/providers/storage/logos.ts";

const env = process.env;
const uuid = () => crypto.randomUUID();
const tag = "CCRS013B-" + uuid();
const oid = id => new mongoose.Types.ObjectId(id);
const collection = name => mongoose.connection.db.collection(name);
const clients = [];
const sessions = new Set();
const enquiry = { name: tag, email: tag.toLowerCase() + "@example.org",
  contactNumber: "+442079460123", description: "Synthetic integration check " + tag };
let cookie = "", worker, config, stage = "preflight", baseline;

function check(ok, label) {
  if (!ok) throw Object.assign(new Error(), { label });
}

async function connect() {
  config = serverSchema.parse(env);
  check(config.NODE_ENV === "development" && config.MONGODB_URI.split("?")[0].endsWith("/ccrs_development"),
    "development configuration required");
  await mongoose.connect(config.MONGODB_URI, { autoIndex: false, autoCreate: false,
    monitorCommands: true, serverSelectionTimeoutMS: 10000 });
  check(mongoose.connection.db.databaseName === "ccrs_development" &&
    (await mongoose.connection.db.command({ ping: 1 })).ok === 1, "database identity");
}

async function isolated(ids) {
  check(!await collection("clients").findOne({ status: "ACTIVE", _id: { $nin: ids } }) &&
    !await collection("notifications").findOne({ status: "ACTIVE", clientId: { $nin: ids } }),
    "unrelated active clients or alerts");
}

// Dedicated process for a failing storage provider and a clean application restart.
// No test routes or changes to the shared server. Only reconcile our own fixture.
async function serve(mode, target, owner) {
  const id = oid(target);
  check(/^CCRS013B-[a-f0-9-]{36}$/.test(owner) &&
    await collection("clients").findOne({ _id: id, ownerName: owner, status: "ACTIVE" }), "worker scope");
  await isolated([id]);
  const storage = localLogos();
  if (mode === "fault") storage.put = async () => { throw new Error("Synthetic storage failure"); };
  const server = createApp(config, storage).listen(0, "127.0.0.1");
  await once(server, "listening");
  let stop;
  if (mode === "restart") {
    mongoose.connection.getClient().on("commandStarted", event => {
      if (event.command.update === "notifications") process.send?.({ repair: true });
    });
    stop = startReconciliation();
  }
  const shutdown = once(process, "disconnect");
  process.send({ port: server.address().port });
  await shutdown;
  await new Promise(resolve => server.close(resolve));
  await stop?.();
}

async function startWorker(mode, client) {
  worker = fork(import.meta.filename, [mode, client.id, tag], { silent: true, execArgv: ["--import", "tsx"],
    env: { ...env, SUPER_ADMIN_EMAIL: "", SUPER_ADMIN_PASSWORD: "" } });
  worker.stdout.resume();
  worker.stderr.resume();
  const child = worker;
  return new Promise((resolve, reject) => {
    child.on("message", message => {
      if (message.repair) child.repaired = true;
      if (message.port) resolve(message.port);
    });
    child.once("exit", () => reject(new Error()));
    child.once("error", reject);
  });
}

async function stopWorker() {
  if (!worker) return;
  const child = worker;
  worker = undefined;
  if (child.connected) child.disconnect();
  const code = child.exitCode ?? (await once(child, "exit"))[0];
  check(code === 0, "worker shutdown");
}

async function http(path, method = "GET", body, expected = 200, options = {}) {
  const form = body instanceof FormData;
  const admin = path.startsWith("/admin/") || path.startsWith("/auth/");
  const headers = { Origin: admin ? config.CORS_ORIGIN : config.PUBLIC_FRONTEND_URL,
    ...(admin && { Cookie: options.cookie ?? cookie, "X-CSRF-Protection": "1" }),
    ...(body !== undefined && !form && { "Content-Type": "application/json" }), ...options.headers };
  const res = await fetch("http://127.0.0.1:" + (options.port ?? config.PORT) + (path.startsWith("/api/v1/") ? path : "/api/v1" + path),
    { method, headers, body: form ? body : JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(25000) });
  if (res.ok && ["/auth/login", "/auth/refresh"].includes(path)) {
    cookie = res.headers.getSetCookie().map(line => line.split(";")[0]).join("; ");
    sessions.add(jwt.decode(cookie.split("; ").find(pair => pair.startsWith("access=")).slice(7)).sid);
  }
  if (admin) check(res.headers.get("cache-control")?.includes("no-store"), "private cache");
  check([expected].flat().includes(res.status), method + " " + path.split("?")[0].replace(/[a-f0-9-]{24,}/gi, ":id")
    + " HTTP " + res.status);
  if (Array.isArray(expected)) { await res.arrayBuffer(); return res.status; }
  if (res.status === 204) return;
  if (res.headers.get("content-type")?.includes("image/png")) return Buffer.from(await res.arrayBuffer());
  return res.json();
}

async function login() {
  await http("/auth/login", "POST", { email: env.SUPER_ADMIN_EMAIL, password: env.SUPER_ADMIN_PASSWORD }, 204);
  check(await collection("sessions").findOne({ _id: [...sessions].at(-1) }), "server session database");
}

const summary = () => http("/admin/dashboard/summary");
const scope = c => ({ clientId: oid(c.id) });
const count = (name, c, filter = {}) => collection(name).countDocuments({ ...scope(c), ...filter });
const inventory = c => http(c.path + "/inventory");
const alerts = c => collection("notifications").find({ ...scope(c), status: "ACTIVE" }).toArray();
const history = c => http(c.path + "/activity?limit=100");
const status = (c, status) => http(c.path + "/status", "PATCH", { status });
const reset = (c, { batchId, epoch }) => http(c.path + "/inventory/reset", "POST", { batchId, epoch, confirm: "RESET" });
const form = (field, data, type, name) => {
  const value = new FormData();
  value.append(field, new Blob([data], { type }), name);
  return value;
};
const json = data => form("file", data, "application/json", "prompts.json");
const logo = async () => form("logo", await QRCode.toBuffer(tag), "image/png", "sample.png");

async function create(suffix) {
  const { client } = await http("/admin/clients", "POST", { ownerName: tag, businessName: tag + suffix,
    googleReviewUrl: "https://g.page/r/CCRSVerification/review" }, 201);
  check(await collection("clients").findOne({ _id: oid(client.id), ownerName: tag }), "client identity");
  const c = { ...client, path: "/admin/clients/" + client.id, pub: "/public/clients/" + client.publicId };
  clients.push(c);
  return c;
}

async function preview(c, n) {
  const drafts = Array.from({ length: n }, (_, i) => ({ draftId: "TEST" + i, category: i < 3 ? "visit" : "service",
    text: "Prompt " + (i + 1) + ": Describe your own experience during your visit.",
    keywords: ["visit"], isUsed: false, language: "english" }));
  const data = JSON.stringify({ categories: n > 3 ? ["visit", "service"] : ["visit"], totalDrafts: n, drafts });
  const result = await http(c.path + "/imports/preview", "POST", json(data));
  check(result.valid && result.validRecords === n, "preview");
  return (expected = 200, key = uuid()) => http(c.path + "/imports/replace", "POST", json(data), expected, {
    headers: { "X-Import-Confirmation": "REPLACE", "X-Preview-Digest": result.previewDigest, "Idempotency-Key": key },
  });
}

async function select(c) {
  const { prompts } = await http(c.pub + "/prompts?category=visit");
  check(prompts.length > 0 && prompts.length <= 5, "selection");
  return prompts;
}
const use = (c, prompt, expected = 204) => http(c.pub + "/prompts/" + prompt.promptId + "/use",
  "POST", { usageToken: prompt.usageToken }, expected);

async function checkDashboard() {
  const data = await summary();
  const totals = { total: 0, used: 0, available: 0, unavailable: 0 };
  const states = { normal: 0, low: 0, exhausted: 0, notImported: 0 };
  for (const c of clients) {
    const row = await collection("clients").findOne({ _id: oid(c.id), ownerName: tag });
    const active = row.status === "ACTIVE";
    const current = { ...scope(c), batchId: row.activeImportBatchId };
    const enabled = await collection("categories").distinct("categoryId", { ...current, enabled: true });
    const total = await collection("review_drafts").countDocuments(current);
    const used = await collection("review_drafts").countDocuments({ ...current, isUsed: true });
    const available = active ? await collection("review_drafts").countDocuments({
      ...current, category: { $in: enabled }, isUsed: false }) : 0;
    const notes = await alerts(c);
    const attention = active && row.activeImportBatchId && available <= 100;
    check(notes.length === (attention ? 1 : 0) && (!attention || notes[0].availableCount === available), "alert count");
    if (row.status === "ARCHIVED") continue;
    totals.total += total;
    totals.used += used;
    totals.available += available;
    totals.unavailable += total - used - available;
    if (active) states[!row.activeImportBatchId ? "notImported" : !available ? "exhausted" : available <= 100 ? "low" : "normal"]++;
    const inv = await inventory(c);
    check(inv.total === total && inv.used === used && inv.available === available, "client inventory");
  }
  const notes = await collection("notifications").find({ status: "ACTIVE" }).toArray();
  check(equal(data.inventory, totals) && equal(data.inventoryClients, states) &&
    data.notifications.unread === notes.filter(n => !n.readAt).length &&
    data.notifications.critical === notes.filter(n => n.severity === "CRITICAL").length, "dashboard DB comparison");
  console.log("Dashboard", stage, totals, states);
}

async function archive(c) {
  const row = await collection("clients").findOne({ _id: oid(c.id), ownerName: tag });
  check(row, "archive scope");
  if (row.status !== "ARCHIVED") {
    if (row.logoUrl) await http(c.path + "/logo", "DELETE", undefined, 204);
    await http(c.path, "DELETE", undefined, 204);
  }
  check(await collection("clients").findOne({ _id: row._id, status: "ARCHIVED", logoUrl: null }) &&
    (await alerts(c)).length === 0, "archive cleanup");
}

async function snapshot(c) {
  const result = [await collection("clients").findOne({ _id: oid(c.id) })];
  for (const name of ["categories", "review_drafts", "notifications", "prompt_events", "activity_logs"]) {
    result.push(await collection(name).find(scope(c)).sort({ _id: 1 }).toArray());
  }
  return JSON.stringify(result);
}

async function recovery(c, key, logoUrl) {
  stage = "failure recovery";
  const port = await startWorker("fault", c);
  const before = await snapshot(c);
  await http(c.path + "/logo", "POST", await logo(), 500, { port });
  await http(logoUrl);
  await http(c.path + "/imports/preview", "POST", json("{"), 400);
  const replace = await preview(c, 101);
  const conflict = await replace(409, key);
  check(conflict.error.code === "DUPLICATE_OPERATION" && before === await snapshot(c),
    "database rollback");
  check(await count("import_batches", c, { outcome: "CONFLICT" }) === 1, "conflict history");
  console.log("Injected storage 500, invalid import 400, duplicate activity 409, transaction rollback verified");
  await stopWorker();

  // A deliberate discrepancy on the synthetic alert only. No Atlas failpoints or index changes.
  const [note] = await alerts(c);
  const changed = await collection("notifications").updateOne({
    _id: note._id, ...scope(c), status: "ACTIVE", availableCount: note.availableCount,
  }, { $set: { availableCount: note.availableCount + 1 } });
  check(changed.modifiedCount === 1, "fixture discrepancy");
  const restarted = await startWorker("restart", c);
  await http("/health/ready", "GET", undefined, 200, { port: restarted });
  for (let i = 0; i < 40 && !worker.repaired; i++) await delay(100);
  const repaired = worker.repaired;
  await stopWorker();
  const [fixed] = await alerts(c);
  check(repaired && fixed._id.equals(note._id) && fixed.availableCount === note.availableCount, "startup repair");
  console.log("Fresh process ready 200, startup reconciliation corrected the same alert");
}

async function races(c) {
  stage = "concurrency";
  const [prompt] = await select(c);
  const used = () => count("prompt_events", c, { action: "USED" });
  const original = await used();
  const pair = await Promise.all([use(c, prompt, [204, 409]), use(c, prompt, [204, 409])]);
  check(pair.sort().join() === "204,409" && await used() === original + 1, "single usage");
  const imports = () => count("activity_logs", c, { action: "INVENTORY_REPLACED" });
  const previous = await imports();
  const [left, right] = await Promise.all([preview(c, 4), preview(c, 5)]);
  const results = await Promise.all([left([200, 409]), right([200, 409])]);
  check(results.sort().join() === "200,409" && await imports() === previous + 1, "single replacement");
  await checkDashboard();
  const [old] = await select(c);
  const replace = await preview(c, 6);
  const [vsReplace] = await Promise.all([use(c, old, [204, 409]), replace()]);
  await use(c, old, 409);
  const version = await inventory(c);
  check(version.total === 6 && version.used === 1 + Number(vsReplace === 204) &&
    await used() === original + 1 + Number(vsReplace === 204), "usage vs replacement");
  const [fresh] = await select(c);
  const [vsReset, result] = await Promise.all([use(c, fresh, [204, 409]), reset(c, version)]);
  await use(c, fresh, 409);
  const current = await inventory(c);
  check(current.used === 0 && current.epoch === version.epoch + 1 &&
    result.resetCount === version.used + Number(vsReset === 204) &&
    await used() === original + 1 + Number(vsReplace === 204) + Number(vsReset === 204), "usage vs reset");
  check(await imports() === previous + 2 && await count("activity_logs", c, { action: "INVENTORY_RESET" }) === 2,
    "activity cardinality");
  console.log("Parallel usage", pair, "imports", results, "usage vs replace", vsReplace, "vs reset", vsReset);
  await checkDashboard();
}

async function enquiryFlow() {
  stage = "enquiry";
  const base = "/admin/enquiries";
  const counts = async (fresh, contacted, closed) => {
    const expected = { total: baseline.enquiries.total + 1, new: baseline.enquiries.new + fresh,
      contacted: baseline.enquiries.contacted + contacted, closed: baseline.enquiries.closed + closed };
    check(equal((await summary()).enquiries, expected) && equal(await http(base + "/summary"), expected), "enquiry counts");
  };
  check(!await collection("enquiries").findOne(enquiry), "unique enquiry");
  if (Date.now() % 600000 > 590000) await delay(11000);
  for (let i = 0; i < 2; i++) {
    const ack = await http("/public/enquiries", "POST", enquiry, 201);
    check(equal(ack, { received: true }), "public receipt");
  }
  const rows = await collection("enquiries").find(enquiry).toArray();
  check(rows.length === 1, "enquiry duplicate");
  const path = base + "/" + rows[0]._id;
  await http("/public/enquiries/" + rows[0]._id, "GET", undefined, 404);
  await http(path, "GET", undefined, 401, { cookie: "" });
  check((await http(path)).enquiry.description === enquiry.description, "enquiry detail");
  await counts(1, 0, 0);
  await http(path + "/status", "PATCH", { status: "CONTACTED" });
  await counts(0, 1, 0);
  await http(path + "/notes", "PATCH", { adminNotes: tag });
  const final = (await http(path + "/status", "PATCH", { status: "CLOSED" })).enquiry;
  check(final.adminNotes === tag && final.contactedAt && final.closedAt, "enquiry history");
  await counts(0, 0, 1);
  console.log("Enquiry 201 twice, one record, public 404, unauthenticated 401, admin workflow 200");
}

async function run() {
  await isolated([]);
  await http("/health");
  await http("/health/ready");
  await http("/admin/dashboard/summary", "GET", undefined, 401, { cookie: "access=invalid" });
  stage = "auth";
  await login();
  const old = cookie;
  await http("/auth/refresh", "POST", {}, 204);
  await http("/auth/me");
  await http("/auth/refresh", "POST", {}, 401, { cookie: old });
  await http("/admin/clients", "GET", undefined, 401);
  check(!await collection("sessions").findOne({ _id: [...sessions][0] }), "replay revocation");
  await login();
  baseline = await summary();
  console.log("ccrs_development ready, invalid auth 401, login/refresh 204, replay and revoked access 401");
  stage = "lifecycle";
  const a = await create(" A");
  const b = await create(" B");
  const logoUrl = (await http(a.path + "/logo", "POST", await logo())).client.logoUrl;
  const key = uuid();
  const first = await (await preview(a, 101))(200, key);
  const qr = await http(a.path + "/qr");
  check(qr.readUInt32BE(16) === 1024 && qr.readUInt32BE(20) === 1024 &&
    a.publicUrl === config.PUBLIC_FRONTEND_URL + "/r/" + a.publicId, "QR");
  const profile = await http(a.pub);
  check(profile.logoUrl === logoUrl && profile.businessName === a.businessName && !profile.ownerName, "public identity");
  await http(logoUrl);
  check((await http(a.pub + "/categories")).categories.some(x => x.categoryId === "visit" && x.available), "category");
  const prompts = await select(a);
  check(prompts.length === 3 && (await inventory(a)).available === 101 && !(await alerts(a)).length, "101");
  await use(b, prompts[0], 403);
  await use(a, prompts[0]);
  const [low] = await alerts(a);
  check(low.type === "INVENTORY_LOW" && low.availableCount === 100, "low threshold");
  check((await history(a)).activities.map(r => r.action).join() === "INVENTORY_IMPORTED,LOGO_UPLOADED,CLIENT_CREATED",
    "lifecycle history");
  await checkDashboard();
  await use(a, prompts[1]);
  const [next] = await alerts(a);
  check(next._id.equals(low._id) && next.availableCount === 99, "same alert");
  await http("/admin/notifications/" + low._id + "/read", "PATCH", undefined, 204);
  const category = enabled => http(a.path + "/categories/service", "PATCH", { batchId: first.batchId, enabled });
  await category(false);
  check((await inventory(a)).available === 1, "last available");
  await use(a, prompts[2]);
  const [critical] = await alerts(a);
  check(critical._id.equals(low._id) && critical.severity === "CRITICAL" &&
    critical.availableCount === 0 && critical.readAt === null, "escalation");
  await checkDashboard();
  await category(true);
  await reset(a, await inventory(a));
  check(!(await alerts(a)).length && (await inventory(a)).available === 101, "reset recovery");
  await (await preview(a, 3))();
  check((await alerts(a))[0].availableCount === 3 && await count("prompt_events", a, { batchId: oid(first.batchId) }) === 4 &&
    (await http(a.path + "/imports")).imports.length === 2, "replacement history");
  console.log("Create 201, logo/import/QR/public 200, use 204, cross-client 403, 101/100/99/1/0 and recovery passed");
  await archive(b);
  await recovery(a, key, logoUrl);
  await races(a);
  stage = "service control";
  await status(a, "INACTIVE");
  await http(a.pub, "GET", undefined, 503);
  await checkDashboard();
  await status(a, "ACTIVE");
  check(qr.equals(await http(a.path + "/qr")) && (await http(a.pub)).businessName === a.businessName, "reactivation");
  await archive(a);
  await http(a.pub, "GET", undefined, 404);
  await http(a.path + "/status", "PATCH", { status: "ACTIVE" }, 404);
  await http(a.path + "/activity", "GET", undefined, 401, { cookie: "" });
  const rows = (await history(a)).activities;
  check(rows[0].action === "CLIENT_ARCHIVED" && new Set(rows.map(x => x.requestId)).size === rows.length &&
    (await history(b)).activities.length === 2 && (await http(b.path + "/imports")).imports.length === 0, "archived isolation");
  check((await http(a.path + "?includeArchived=true")).client.status === "ARCHIVED", "archived profile");
  console.log("Inactive 503, reactivated same QR 200, archived public/mutation 404, history 200/401");
  await enquiryFlow();
}

function report(error) {
  console.error("Failed", stage, error.label ?? error.name, error.stack?.match(/verify-integration\.mjs:(\d+)/)?.[1] ?? "");
  process.exitCode = 1;
}

async function cleanup() {
  stage = "cleanup";
  await stopWorker().catch(report);
  if (!baseline && !sessions.size) return;
  for (const c of clients) await archive(c).catch(report);
  try {
    const enquiries = collection("enquiries");
    for (const row of await enquiries.find(enquiry).toArray()) {
      check((await enquiries.deleteOne({ _id: row._id, ...enquiry })).deletedCount === 1, "enquiry removal");
    }
    if (baseline) {
      const current = await summary();
      check(equal(current.enquiries, baseline.enquiries) && equal(current.inventory, baseline.inventory) &&
        equal(current.notifications, baseline.notifications) && current.clients.total === baseline.clients.total &&
        current.clients.archived === baseline.clients.archived + clients.length, "restored baseline");
      await isolated([]);
      console.log("Cleanup verified", clients.length, "archived, inventory, alerts and enquiries at baseline");
    }
  } catch (error) { report(error); }
  try {
    await http("/auth/logout", "POST", {}, 204);
    await http("/admin/dashboard/summary", "GET", undefined, 401);
    check(!await collection("sessions").findOne({ _id: { $in: [...sessions] } }), "session cleanup");
    console.log("Logout 204, protected route 401, sessions revoked");
  } catch (error) { report(error); }
}

const mode = process.argv[2];
try {
  await connect();
  if (process.send && ["fault", "restart"].includes(mode)) {
    await serve(mode, process.argv[3], process.argv[4]);
  } else {
    check(!mode, "unexpected argument");
    try { await run(); } catch (error) { report(error); } finally { await cleanup(); }
  }
} catch (error) { report(error); }
finally { await mongoose.disconnect(); }
