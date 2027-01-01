# CCRS-DEPLOY-001 — Vercel deployment guide

Release is pending approval, backup, storage migration and hosted verification. Use two Vercel projects from the same repository. No additional database or cluster is required. The approved Atlas database is named ccrs_development. Treat it as live data. Stop development writers, seed jobs, test scripts, local reconciliation workers and local servers using this URI before cutover. Keep them stopped after release.

## Project settings

| Setting | Frontend | Backend |
| --- | --- | --- |
| Root Directory | frontend | backend |
| Framework Preset | Vite | Other (framework null) |
| Node.js | 24.x | 24.x |
| Install Command | npm ci --include=dev | npm ci --include=dev |
| Build Command | npm run build | npm run build |
| Output Directory | dist | public (intentionally empty static root) |
| Runtime | Static SPA | Node function api/index.ts, 120 seconds |
| Domain examples | app.example.org | api.example.org |

Use individual project roots and their checked-in vercel.json files. Disable automatic production releases until the manual gates below pass. The backend routes /api/* to one function. Do not set a start command, PORT, local uploads mount or static output pointing at the backend dist directory. Use one available function region close to the existing Atlas cluster. Enable Fluid compute and Performance memory (4 GB). Use Pro or Enterprise for the minute schedule and larger requests.

### Production environment only

Replace the example hosts with controlled HTTPS domains under the same registrable domain. Use the existing printed QR host for the frontend, preserve DNS and serve /r/:publicId there. A changed host can strand printed links even when public IDs remain stable.

| Project | Variable | Value or source |
| --- | --- | --- |
| Frontend | VITE_API_BASE_URL | https://api.example.org/api/v1 at build time. No trailing slash. |
| Backend | NODE_ENV | production at runtime |
| Backend | VERCEL_ENV | production, supplied by Vercel. Enable system environment variables. |
| Backend | MONGODB_URI | Existing Atlas SRV URI with credentials and exact /ccrs_development path. Store as sensitive. |
| Backend | APPROVED_ATLAS_HOST | Independently verify the existing cluster hostname in Atlas. Supply the lowercase hostname only, without credentials, scheme, port, path or query. |
| Backend | APPROVED_DATABASE | ccrs_development exactly |
| Backend | CORS_ORIGIN | https://app.example.org with no path or trailing slash |
| Backend | PUBLIC_FRONTEND_URL | Same stable frontend origin serving the printed links |
| Backend | JWT_SECRET | Sensitive, at least 32 characters. Use a high-entropy signing key shared by all instances. A new key invalidates existing sessions and prompt tokens. |
| Backend | CRON_SECRET | Independent high-entropy sensitive value of at least 32 characters. Redeploy after rotation. |
| Backend | NODEJS_HELPERS | 0 to leave body parsing to Express and Multer |
| Backend | VERCEL_SUPPORT_LARGE_REQUEST_BODY | 1 to enable the 20 MiB request beta |

No credentials belong in VITE_* variables or repository files. Do not provide seed credentials, test URIs or Atlas access to preview builds. The backend returns 503 outside production. Withhold the real API base from previews. Keep protected deployment aliases from serving production traffic.

## Before any release

1. Confirm ownership, database name, cluster identity, approved origins and QR URL history. Back up Atlas including clients, imports, consumption events, sessions and indexes. Preserve an encrypted copy of backend/uploads/logos and record a private checksummed manifest. Verify snapshot availability and a recovery procedure with agreed retention and recovery objectives. Freeze writes for the final comparison. Do not seed, reset inventory or run historical reconciliation.
2. Restrict the Atlas user to this database. Confirm TLS, replica-set transactions, startup index and collection creation permissions, GridFS access, rate counter updates and scheduled job writes. Use approved Vercel egress addresses with the Atlas IP access list. Avoid unrestricted network access. The entry rejects unrelated hosts, paths and URI overrides. Allowed options are retryWrites, retryReads, w, authSource and appName. The standalone server's production denylist remains active.
3. After approval, run the local inventory-only dry run from backend with `node --import tsx scripts/logo-dry-run.mjs`. It checks regular UUID PNG files, validation and byte counts without connecting or writing. Review ignored files, missing files, invalid PNGs and large responses. The optional [offline comparison](#offline-logo-comparison) requires a trusted manifest including archived clients.
4. Obtain separate approval for copying logos. The dry run has no apply mode. Before switching traffic, copy verified referenced bytes into the existing database's ccrs_logos GridFS bucket using the original UUID.png filename. Skip byte-identical target files, stop on conflicts, verify checksums and retain originals. Never rewrite client logo URLs or QR identities. Missing GridFS files will return 404. No fallback to ephemeral disk exists on Vercel.
5. With release authorization, configure both projects and domains, deploy the backend and then the frontend. The first database-backed request or scheduled invocation initializes indexes. Cron runs automatically in production and may repair alert state. Review existing index definitions before launch. Never automatically drop conflicting indexes. Check the Vercel function trace for the QR PNG codec, production dependencies and accidental inclusion of uploads or tests.
6. Probe GET /api/v1/health (200) and /api/v1/health/ready (200 after connection, 503 unavailable). Verify direct SPA reloads for /admin/login, /admin/clients and a known /r/:publicId, static MIME types, existing logo bytes and QR links. Verify login, refresh rotation, CSRF rejection, logout, cross-origin preflight, 429 behavior, upload sizes and cron logs under approved testing conditions. No synthetic writes or destructive testing against existing client data.
7. Monitor connection count, cold starts, timeout and error rates, pending imports, orphaned chunks, failed cleanup, cron progress and disk quota. Keep credentials, request bodies, query strings and cookies out of platform logs. If rollback is necessary, pause traffic and cron, retain both storage copies, and revert to a compatible release. Reconcile any new GridFS-only logos before returning to local storage. Never restore over newer client data without review and explicit approval.

## Offline logo comparison

Use an approved, private, point-in-time export outside the repository. From backend run `node --import tsx scripts/logo-dry-run.mjs /protected/path/manifest.json`. The script reads local files and the supplied JSON only. It has no write mode. Without a manifest it reports local validation counts with a null plan.

The JSON object must contain both arrays below.

- `references` contains every non-null client logo path, including archived clients, in the form `/api/v1/assets/logos/<uuid>.png`. Supply no customer names or other fields.
- `gridfs` contains one object per target file with `filename` (the original UUID.png) and `sha256` (64 lowercase hex digits computed over the exact stored bytes). Supply an empty array only after verifying that the bucket is empty.

Review counts for distinct copies, identical files, checksum conflicts, missing local sources and unreferenced local files. A duplicate target filename, malformed manifest, invalid PNG, missing source or conflict blocks the check. Large files flagged by overResponseLimit need a streamed retrieval check. Repeated client references count once. No asset identifiers are printed. Counts alone cannot prove completeness of the export. Do not remove unreferenced assets.

## Runtime decisions and limits

- Direct same-site HTTPS subdomains keep host-only Secure, HttpOnly, SameSite=Strict cookies on the API. The existing credentialed client, exact Origin checks and X-CSRF-Protection header remain required. Unrelated vercel.app domains can break Strict cookie delivery. A frontend reverse proxy was evaluated. It would introduce a second forwarding boundary for client IP limits and upload handling. No API proxy is enabled.
- The entry never listens on a port. Liveness and preflights skip initialization. Concurrent cold requests share initialization and subsequent requests reuse a pool capped at five application connections per instance, plus driver monitoring connections. Failed initialization can retry. Cold starts perform idempotent index creation. Budget Atlas connections across all concurrent instances. Transactions still require a replica set. A function timeout can leave pending work. Check state before retrying.
- Login, public reads, prompt selection, usage and enquiries use atomic counters in ccrs_rate_limits with a TTL index. Vercel-only keys use the [platform IP header](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for) and a keyed digest. Express trust proxy stays disabled. Verify the actual edge path and add edge abuse protection. A signing key rotation changes counter keys.
- [Vercel Cron](https://vercel.com/docs/cron-jobs/usage-and-pricing) invokes GET /api/internal/reconcile every minute using the [bearer secret](https://vercel.com/docs/cron-jobs/manage-cron-jobs). The job scans up to 25 active clients and 25 active alerts per run. A 130-second lease and cursors in ccrs_jobs survive cold starts. Failed clients are retried on later passes. No interval, listener drain or shutdown callback is required on Vercel.
- [Function limits](https://vercel.com/docs/functions/limitations) include a default 4.5 MB request limit, 4.5 MB buffered response limit and standard 250 MB uncompressed bundle budget. Full 10 MiB multipart JSON support requires the 20 MiB beta settings above. Confirm availability before release. The API retains its 2 MiB PNG and 10 MiB JSON limits. GridFS logo reads stream. Check large JSON responses, multipart overhead and near-limit imports on the deployment. The configured [duration](https://vercel.com/docs/functions/configuring-functions/duration) is 120 seconds. Browser timeouts may fire earlier. Neither function bundle size nor hosted performance has been verified.

## Standalone local operation before cutover

Run backend commands from `backend/`. Keep secrets in a protected environment.
Set NODE_ENV=development and use a transaction-capable replica set or Atlas
cluster. The database path in MONGODB_URI must be /ccrs_development before
any query options. A local example is `mongodb://127.0.0.1:27017/ccrs_development`
with a local replica set. Preserve credentials and connection options when
changing the database path. Check shell overrides before launching.

1. Stop the development watcher and server before changing the database.
2. Verify the effective database is ccrs_development and inspect its inventory
   before any initialization. Never copy legacy records or sessions.
3. Run `npm run typecheck`, `npm run build` and `npm test`.
4. For initial setup, provide the existing seed settings securely and run
   `npm run seed:admin`. The seed only inserts a missing singleton.
5. Run `npm start` or `npm run dev`. Startup creates the required indexes.
   Verify both health routes and the [index inventory](DATABASE_SCHEMA.md#ccrs-fix-003--database-boundary).


Local npm start uses dist/src/server.js, PORT (default 3000), local logo files and in-process limits and reconciliation. SIGTERM and SIGINT drain the listener and disconnect with a 15-second deadline. Never run these development steps against the live deployment database after cutover.
