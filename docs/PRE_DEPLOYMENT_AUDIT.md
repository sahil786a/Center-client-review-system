# CCRS-FINAL-001 pre-deployment audit

**NOT READY.** Live persistence and deployment checks remain open. No deployment, production or legacy access, shared data changes, cleanup or load test occurred.

## Findings and fixes

| Severity | Finding and cause | Resolution |
| --- | --- | --- |
| P0 | Replacement trusted incoming false flags and deleted the only draft-level record of consumption. The same prompt could return with a different ID or after an intervening import. | Preserve normalized text hashes per client inside the replacement transaction. Match incoming content against current and retired usage. Only a confirmed reset releases this restriction. Updated both confirmation messages and race expectations. |
| P1 | A release could compile with an HTTP API URL or fail only at runtime with missing settings. Direct Vercel SPA links lacked a project fallback. | Validate the HTTPS versioned endpoint at build time and add frontend/vercel.json. Live routing remains open. |
| P2 | Import accepted category path segments and identifiers too long for public queries or usage tokens. | Reject dot segments for categories and enforce well-formed, control-free identifiers of up to 256 UTF-16 units at preview and replacement. |
| P2 | npm reported two moderate frontend dependency advisories. | Compatible lockfile updates for minimatch and @isaacs/nonrecursive-glob-match. Both audits reported zero after remediation. No forced upgrade. |
| P3 | Trailing whitespace in landing.css. | Removed. |

### Scope and remaining risk

- Existing usage for text deleted before this change cannot reliably be reconstructed from draft IDs. Reconcile trusted historical records before reimport. Already imported invalid identifiers are unchanged. Authorized reset releases prior restrictions for omitted text as well as clearing current used flags. Reset counts refer to current rows.
- Static review and automated checks cover authentication, client lifecycle, uploads, QR, imports, inventory, public selection, notifications, histories, dashboard and enquiries. The application uses a single Super Admin. Client operations must remain scoped by client and active batch. Restore and deletion condition on archived state, with exact client ID confirmation for deletion. Browser clipboard and Google navigation never establish publication.
- Reviewed session cookies, token verification, CSRF origin and header, CORS, validation, URL allowlisting, private cache controls and reduced request logging. Production sets Secure, HttpOnly, Strict and host-prefixed auth cookies. No independent production security assessment. Default proxy handling can group clients under a single limiter IP. Counters remain per process.
- Reviewed lazy routes, query invalidation, bounded lists, dashboard lookups, reconciliation paging and landing animation cleanup. Reconciliation processes individual client transactions. Replacement searches prior batches within one client. Long histories and reset write costs require staging measurements. Actual index plans, orphaned records and storage consistency are **NOT VERIFIED**.

## Verification evidence

- Final serial Vitest runs with one worker passed 171/171 backend tests in 17 files and 149/149 frontend tests in 15 files. During overlapping checks the backend bcrypt seed test timed out and six frontend lazy route and layout heading assertions failed. Timing sensitivity remains a risk. No timeout increases or skipped tests.
- Both typechecks, frontend lint and both production builds passed. The frontend rejected the local HTTP URL and built with https://api.example.org/api/v1 as a placeholder. Rebuild with the actual deployment endpoint. The main JS chunk was 399.99 kB, 123.89 kB gzip. The updated integration script passed syntax checking only.

- Local HTTP with the real development application and no database connection returned health 200, readiness 503, anonymous client list 401 and unknown path 404. The compiled npm start entry rejected invalid PORT before connecting. Successful compiled startup, connected readiness and graceful shutdown are **NOT VERIFIED**.
- Headless Chrome on Vite measured Home, About, Services, an unknown route and /admin/login with the API offline at 320, 390, 768, 1024, 1440 and 1920 px. No document horizontal overflow, console.error calls or uncaught page exceptions were detected. These measurements exclude network failures. Authenticated navigation, charts, dialogs, focus, upload controls, visual alignment, animation smoothness and live public QR rendering are **NOT VERIFIED**.
- Automatic approval review rejected synthetic writes to shared ccrs_development. No live client or enquiry was created. Real PNG and JSON operations, category availability, clipboard, usage recording, Google navigation, alert and dashboard deltas, lifecycle races, QR reuse and enquiry management are **NOT VERIFIED**. Automated persistence doubles do not establish transaction behavior on MongoDB.
- Git working and staged whitespace checks passed. The staging area was empty. Tracked environment filenames were examples only. No repository history secret scan or capacity claim.

## Release checklist

- [ ] Run the complete browser and API workflow on an approved isolated transaction-capable development database. Verify consumption across omission, reimport, reset and concurrent replacement. Scope writes to synthetic records. Obtain separate approval before irreversible cleanup.
- [ ] Inspect effective database identity, indexes, least privilege, TLS, startup, SIGTERM drain, reconciliation, orphan reports and coordinated database/logo restore in staging.
- [ ] Configure the [Vercel backend project](DEPLOYMENT_GUIDE.md), approved existing Atlas target, GridFS transfer, cron, readiness, shared limits and log redaction under CCRS-DEPLOY-001.
- [ ] Configure Vercel root, real HTTPS API base and stable public origin. Exercise SPA deep links, same-site custom domains, exact allowed origins, cookie refresh, CSRF and 429 handling.
- [ ] Repeat authenticated and public visual checks across all six widths. Validate real bundle loading and complete security and recovery gates in the [deployment guide](DEPLOYMENT_GUIDE.md). Keep any separately authorized synthetic load in ccrs_loadtest.

## CCRS-FINAL-002 — NOT READY

### Isolation and live verification

No PREDEPLOY_MONGODB_URI or backend/.env.predeploy was available. Verification stopped before network access. No database, credentials, seed, index, client, session or enquiry was changed. Development configuration remains untouched. Production now rejects ccrs_predeploy_test case-insensitively.

1. Provision an empty, transaction-capable MongoDB replica set database named ccrs_predeploy_test on an isolated nonproduction deployment. Use a dedicated authenticated account with readWrite on that database only, no inherited cross-database access, TLS and restricted network access. Confirm effective permissions independently.
2. Store only PREDEPLOY_MONGODB_URI in git-ignored backend/.env.predeploy with owner-only permissions. Use the exact /ccrs_predeploy_test path, no dbName override. Keep credentials out of chat, Git and command arguments. From backend run `node --env-file=.env.predeploy scripts/verify-predeploy.mjs`. This offline preflight parses the target and credential presence only. It cannot prove connectivity, privileges or cluster identity.
3. Before any write obtain explicit authorization for synthetic setup, startup indexes, sessions, client operations, usage and enquiries. Use a dedicated test process with a fresh signing key, synthetic admin, isolated logo directory and local origins. Recheck the effective database and granted roles before initialization. Never point the development verification scripts or development seed command at this database. Request separate approval naming synthetic records before permanent deletion or irreversible cleanup.
4. **NOT VERIFIED** — login and refresh, profile create/edit, PNG and QR, JSON replacement and prior consumption, categories, public usage, clipboard and Google navigation, archive/restore/reactivation, permanent deletion, dashboard and alerts, enquiries and graceful shutdown. All authenticated browser checks at mobile, tablet and desktop widths remain open, including console, failed requests, overflow, uploads and dialogs.

Targeted offline checks passed from backend with `npm run typecheck`, five database isolation tests and two Node tests in `node --test tests/predeploy-offline.test.mjs`. No live or load results are implied.

### Historical consumption reconciliation report and migration proposal

**Population and affected counts unknown.** Code inspection found that USED events retain client, batch, epoch and draft ID. Replacement removed older draft text, and historical imports marked used may lack USED events entirely. Neither a reused ID nor an absent event proves consumption state. No client export was supplied or read.

Run `node scripts/reconcile-dry-run.mjs --dry-run < protected-snapshot.json` from backend using a separately authorized, consistent offline export for one client outside Git. No database connection or apply mode exists. See tests/predeploy-offline.test.mjs for a synthetic input. Supply string ObjectIds clientId and activeBatchId, integer inventoryEpoch and four arrays.

- uses contains USED tuples of clientId, batchId, draftId and epoch.
- evidence contains verified original batch tuples of clientId, batchId, draftId and contentHash. Derive SHA-256 hex from original text using import normalization (NFKC, trim, collapse whitespace, lowercase). Verify provenance against that exact successful batch.
- active contains current draft tuples with contentHash and boolean isUsed.
- retired contains clientId, batchId and contentHash per existing retiredUsedHashes entry.

The count-only report separates beforeReset events, unresolved mappings, missing retiredHashes and proposed activeFlags. It ignores older epochs and rejects mixed clients, inconsistent hash mappings and future epochs. Synthetic checks found one missing retired hash, one active flag, one unresolved use and one pre-reset event. Repeating with the proposed state gave zero additional changes. The report cannot infer missing imports or verify source completeness.

Before any migration, reconcile reset chronology, original imported flags and incomplete evidence manually. Withhold ambiguous candidates. Obtain separate written approval for the exact client, evidence manifest and counts. Back up and rehearse restoration. In a future reviewed migration, lock the client transactionally, revalidate active batch, epoch and snapshot version, abort on drift, add proven hashes only to owned successful retired batches and set only corresponding active false flags to true. Never clear usage or synthesize events. Resync alerts, verify counts and dashboard, audit the approved changes and rerun the dry run. Roll back on mismatch before commit. Any post-commit recovery requires separate approval and protection of newer usage.
