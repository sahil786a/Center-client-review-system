# Backend deployment guide

## Development database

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

## Optional Atlas account hardening

An Atlas project administrator can open Database Access, add a database user,
grant readWrite only on ccrs_development and restrict access to the development
cluster. Store the new credential in the approved secret store. Schedule a
separate authorized switch and verify startup, seeding permissions, transaction
support and denied access to unrelated databases. Leave the legacy account
and its permissions untouched. See [Atlas database users](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/).

## Runtime configuration

Run from backend/ so dotenv and local uploads resolve correctly. Existing process variables take precedence. Use a protected secret store and a reviewed release configuration. Never promote a developer .env.

| Variable | Requirement |
| --- | --- |
| NODE_ENV | Defaults to development. Explicitly set production for release. Reserve test for isolated checks. |
| PORT | Integer 1–65535, default 3000. Bind behind a restricted network boundary. |
| MONGODB_URI | Explicit dedicated database path, authenticated TLS, transaction-capable replica set or cluster. Preserve required connection options. |
| CORS_ORIGIN | Exact admin browser origin including nondefault port |
| PUBLIC_FRONTEND_URL | Exact public origin up to 255 characters. Keep stable for printed QR links. |
| JWT_SECRET | Required signing secret, minimum 32 trimmed characters. Generate at least 32 random bytes and hex encode. Share securely across replicas. Plan for session invalidation on rotation. |
| SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD | Initial seed job only. See [setup](../README.md) for constraints. |
| LOADTEST_MONGODB_URI | Separate harness only. Never supply as a runtime URI. CCRS-013C remains deferred. |

Use canonical HTTPS origins without credentials, paths, trailing slashes, query strings or fragments. Keep admin and API same-site for Strict cookies. Serve the frontend route /r/:publicId directly on reload. Preserve the permanent origin across releases.

## Release gates

1. Verify the intended production database name independently before seeding or starting. The shared guard checks the driver's effective name before initialization. All environments block the legacy database. Production also rejects ccrs_development, ccrs_loadtest, test, admin, config and local case-insensitively. Other names still require operator verification.
2. Use separate production credentials restricted to that database and approved networks. Grant only required collection reads, writes, transactions and startup collection/index creation. Limit activity logs to find and insert for application data access. Restrict admin provisioning to the seed job. Validate required startup commands and denied unrelated access in staging. Keep restore and database administration privileges separate.
3. Run npm ci, npm run typecheck, npm test and npm run build in a clean build environment. The optional first seed job needs tsx from development dependencies. Run npm start with the compiled dist/src/server.js, locked runtime dependencies and the correct working directory. Check startup index creation against [the schema](DATABASE_SCHEMA.md). Investigate conflicts before rollout. Never drop indexes automatically.
4. Terminate HTTPS at a trusted edge. Block direct backend ingress, strip untrusted forwarding headers, enforce request limits with multipart overhead and prohibit caching private and mutable responses. Express currently leaves trust proxy disabled. Proxied clients may share one limiter IP. Verify the actual network path and client IP behavior before release. Any [proxy trust configuration](https://expressjs.com/en/guide/behind-proxies/) needs separately reviewed proxy addresses and tests. Never trust arbitrary forwarded IPs.
5. Keep application limits enabled. Enforce shared limits at the edge before scaling. Per-process counters reset on restart and differ across instances. Cover login, public QR reads, selections, usage and enquiries using the [API limits](API_CONTRACT.md). Fixed ten-minute enquiry windows permit identical submissions across a boundary. Verify browser CORS, Origin, CSRF, secure cookies and 429 handling in staging.
6. Persist uploads/logos under the backend working directory on a restricted durable volume. Multiple instances need consistent shared storage. Serve only through the validated asset handler. Do not expose the upload directory. Test replacement, removal, storage failures and capacity alarms.
7. Define recovery time, data loss and retention limits. Encrypt backups of MongoDB and logo files, protect keys separately and coordinate snapshots since file writes and DB commits are separate. Rehearse isolated restoration, verify indexes, inventory and logo references, and address restored sessions before reopening traffic. Document rollback to a compatible build.
8. Repeat the [performance plan](LOAD_TEST_REPORT.md) only with separate authorization and adequate isolated capacity. Three interrupted local Stage 1 samples do not establish sustained latency, Atlas capacity or support for 100–300 clients. Keep the [security gates](SECURITY_AUDIT.md) open until evidenced.

## Operations

Probe GET /api/v1/health for liveness and GET /api/v1/health/ready for traffic admission. Require 200. A 503 indicates a disconnected database. Readiness alone does not verify permissions, transactions, storage or reconciliation. Watch startup failures, notification reconciliation (immediate and every minute), HTTP errors, latency, connection usage and disk pressure. Redact headers, bodies, credentials and personal data in proxy and monitoring logs.

Drain traffic before SIGTERM or SIGINT. Allow longer than the internal 15-second deadline for listener closure, reconciliation shutdown and Mongoose disconnect. Alert on forced exits. Check pending imports, alert recovery and detached files before resuming after a crash.
