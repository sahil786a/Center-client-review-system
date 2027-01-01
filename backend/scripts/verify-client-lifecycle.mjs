// From backend, with an idle development database, run
// node --env-file=.env --import tsx scripts/verify-client-lifecycle.mjs
// Starts a loopback server. Only this run's tagged fixtures qualify for cleanup.
import { ClientDeletion } from "../src/modules/clients/lifecycle.ts";
import { once } from "node:events";
import { isDeepStrictEqual as equal } from "node:util";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import QRCode from "qrcode";
import { createApp } from "../src/app.ts";
import { serverSchema } from "../src/config/env.ts";
import { localLogos } from "../src/providers/storage/logos.ts";

const env = process.env;
const uuid = () => crypto.randomUUID();
const tag = "FIX011-" + uuid();
const oid = id => new mongoose.Types.ObjectId(id);
const collection = name => mongoose.connection.db.collection(name);
const clients = [];
const sessions = new Set();
let cookie = "", config, stage = "preflight", baseline;

function check(ok, label) {
  if (!ok) throw Object.assign(new Error(), { label });
}

async function connect() {
  config = serverSchema.parse(env);
  check(config.NODE_ENV === "development" && config.MONGODB_URI.split("?")[0].endsWith("/ccrs_development"),
    "development configuration required");
  await mongoose.connect(config.MONGODB_URI, { autoIndex: false, autoCreate: false,
    serverSelectionTimeoutMS: 10000 });
  check(mongoose.connection.db.databaseName === "ccrs_development" &&
    (await mongoose.connection.db.command({ ping: 1 })).ok === 1, "database identity");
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
const alerts = c => collection("notifications").find({ ...scope(c), status: "ACTIVE" }).toArray();
const history = c => http(c.path + "/activity?limit=100");
const status = (c, status) => http(c.path + "/status", "PATCH", { status });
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
const names=['categories','review_drafts','prompt_events','activity_logs','import_batches','notifications']
const counts=async c=>Promise.all(names.map(n=>count(n,c)))
const profile=async c=>(await http(c.path+'?includeArchived=true')).client
const restore=(c,expected=200)=>http(c.path+'/restore','POST',{},expected)
const archive=c=>http(c.path,'DELETE',undefined,204)
const owned=async c=>{
 check(clients.includes(c)&&c.ownerName===tag,'fixture identity')
 const row=await collection('clients').findOne({_id:oid(c.id)})
 if(row)check(row.ownerName===tag&&row.clientId===c.clientId&&row.publicId===c.publicId,'fixture scope')
 return row
}
async function erase(c,expected=204,clientId=c.clientId){
 check(await owned(c),'verify fixture before permanent deletion')
 return http(c.path+'/permanent','DELETE',{clientId},expected)
}
let server
try{
 await connect()
 stage='start isolated local server'
 server=createApp(config).listen(0,'127.0.0.1')
 await once(server,'listening')
 config.PORT=server.address().port
 stage='authenticate'
 await login()
 baseline=await summary()
 stage='create synthetic pair'
 const a=await create('A'), b=await create('B')
 await erase(a,409)
 await restore(a,409)
 await http(a.path+'/restore','POST',{},401,{cookie:''})
 await http(a.path+'/permanent','DELETE',{clientId:a.clientId},401,{cookie:''})
 await status(b,'INACTIVE')
 await erase(b,409)
 await archive(b)
 await restore(b)
 check((await profile(b)).status==='INACTIVE','inactive archive restore')
 stage='import, logo and use'
 const image=(await http(a.path+'/logo','POST',await logo())).client.logoUrl
 await (await preview(a,4))()
 await use(a,(await select(a))[0])
 const before=await profile(a), qr=await http(a.path+'/qr')
 check(before.inventory.used===1&&(await alerts(a)).length===1,'use + notification')
 const earlier = (await history(a)).activities
 await archive(a)
 const archived=await profile(a)
 check(archived.inventory.total===4&&archived.inventory.used===1&&archived.inventory.available===0&&!(await alerts(a)).length,'archived inventory')
 await http(a.pub,'GET',undefined,404)
 await erase(a,400,a.clientId+' ')
 const archivedSummary = await summary()
 check(archivedSummary.clients.archived === baseline.clients.archived + 1 &&
   equal(archivedSummary.inventory, baseline.inventory), 'archived dashboard')
 stage='restore'
 await restore(a)
 const after=await profile(a)
 check(after.status==='INACTIVE'&&after.deletedAt===null&&after.logoUrl===image&&after.publicUrl===a.publicUrl&&after.clientId===a.clientId&&after.publicId===a.publicId&&after.inventory.used===1&&after.inventory.batchId===before.inventory.batchId&&after.importSummary.successful===1&&(await history(a)).activities.some(e=>e.action==='CLIENT_RESTORED')&&!(await alerts(a)).length,'restored data')
 const restoredSummary = await summary()
 check(restoredSummary.clients.inactive === baseline.clients.inactive + 2 &&
   restoredSummary.inventory.used === baseline.inventory.used + 1 &&
   restoredSummary.inventory.available === baseline.inventory.available, 'restored dashboard')
 const retained = (await history(a)).activities
 check(earlier.length && earlier.every(event => retained.some(row => equal(event, row))), 'prior activity retained')
 await http(a.pub,'GET',undefined,503)
 await status(a,'ACTIVE')
 check(qr.equals(await http(a.path+'/qr'))&&(await http(a.pub)).businessName===a.businessName&&(await alerts(a)).length===1,'reactivation')
 await archive(a)
 stage='rollback'
 const prior=await counts(a), other=await counts(b)
 check(prior.every(x=>x>0),'all collections populated')
 const original=ClientDeletion.create
 ClientDeletion.create=async function(rows,...args){
   if(rows[0]._id.equals(oid(a.id)))throw new Error('Synthetic rollback')
   return original.call(this,rows,...args)
 }
 try{await erase(a,500)}finally{ClientDeletion.create=original}
 check(equal(await counts(a),prior)&&(await owned(a)).status==='ARCHIVED','rollback')
 stage='permanent deletion'
 await erase(a)
 check(!(await owned(a))&&(await counts(a)).every(n=>n===0)&&equal(await counts(b),other),'isolation')
 check(await collection('client_deletions').findOne({_id:oid(a.id)}),'deletion audit')
 await http(image,'GET',undefined,404)
 try{await localLogos().get(image.split('/').pop());check(false,'asset remained')}catch(e){check(e.code==='ENOENT','asset cleanup')}
 stage='concurrency'
 await archive(b)
 const pair=await Promise.all([erase(b,[204,409]),restore(b,[200,404])])
 check(['204,404','409,200'].includes(pair.join()),'one winner')
 if(pair[1]===200){check((await owned(b)).status==='INACTIVE','race restored');await archive(b);await erase(b)}
 const end=await summary()
 for(const k of ['clients','inventory','inventoryClients','notifications','enquiries'])check(equal(end[k],baseline[k]),'dashboard '+k)
 console.log('PASS lifecycle, rollback, isolation, logo cleanup, dashboard, race',pair)
}catch(e){console.log('FAIL',stage,e.label||e.name,e.code||'');process.exitCode=1}
finally{
 for(const c of clients)try{
  const row=await owned(c)
  if(row){if(row.status!=='ARCHIVED')await archive(c);await erase(c)}
 }catch{console.log('Synthetic cleanup incomplete',c.id);process.exitCode=1}
 if(cookie)await http('/auth/logout','POST',{},204).catch(()=>{console.log('logout failed');process.exitCode=1})
 server?.close()
 await mongoose.disconnect()
}
