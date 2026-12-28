## CCRS-002 — Backend foundation

Added strict NodeNext compilation, validated configuration, MongoDB lifecycle management, Express security middleware, request logging and IDs, standardized errors, health probes and graceful shutdown.

Typecheck and build passed. All 7 Vitest and Supertest tests passed without a live database.

## CCRS-003 — Super Admin authentication

Added singleton seeding, login, rotating session cookies, replay revocation,
logout, profile lookup, authorization, CSRF checks and login throttling.
Server startup now requires JWT_SECRET and CORS_ORIGIN.
Typecheck, build and all 20 tests passed.

## CCRS-004 — Super Admin client management

Added shared client storage, unique immutable identifiers, validated profile
changes, filtered pagination, status controls and guarded soft deletion.
Typecheck, build and all 28 tests passed.

## CCRS-FIX-001 — Repository layout

Moved backend source, tests, environment files and runtime folders under
`backend/`. Consolidated TypeScript configuration and corrected npm, Vitest
and dotenv paths. The compiled server now runs from `dist/src/server.js`.
Moved documentation to `docs/` and consolidated repository guidance, ignore
rules and workflows at the root. No API or database schema changes.

## CCRS-FIX-002 — Login investigation

Recorded successful live authentication checks against the configured database
and reviewed fresh compiled-server logs. The earlier HTTP 500 remains unexplained.
No runtime or credential changes were made.

## CCRS-004 — Live verification, 2026-12-23

Verified client management and all five expected client indexes against the
development database. The single dummy client was archived and remained
ineligible for reactivation. No source changes were needed.

## CCRS-005 — Client logos and QR downloads

Added validated PNG logo management, local storage with guarded cleanup,
a public asset route and a partial logoUrl index. Client responses include
publicUrl. Downloadable QR images use the required PUBLIC_FRONTEND_URL
origin and immutable publicId. Typecheck, build and 35 tests passed.

## CCRS-005 — Live verification, 2026-12-23

Verified the logo lifecycle, failed replacement protection, independent QR
decoding, access controls and six client indexes against development MongoDB.
Removed both test files, archived the dummy client and verified logout.
No application changes were needed.

## CCRS-006 — JSON inventory imports

Added the agreed draft contract, 10 MiB file limit, field validation,
normalized duplicate detection, category counts and read-only preview.
Confirmed replacements bind the file to one tenant and inventory version.
Transactions preserve prior inventory on failure and retain batch history.
All 54 tests, typecheck and build passed.

## CCRS-FIX-003 — Dedicated development database

Isolated development in ccrs_development. Added a shared connection guard
for startup and seeding. Initialized fresh collections and indexes without
migrating records. Verified live CCRS-003 through CCRS-006, including actual
rollback and concurrent replacement. Confirmed legacy data and indexes unchanged.

Corrected a reproducible QR renderer rounding error that produced 1023 pixels
for some public IDs. Added regression tests for database isolation and QR size.
Backend typecheck, build and 59 tests passed.

## CCRS-007 — Category and inventory management

Added protected category listing, display-name and availability controls,
filtered inventory statistics and a versioned reset. Added internal random
prompt selection, atomic usage tracking and retained prompt event history.
Typecheck, build and all 75 automated tests passed.

## CCRS-007 — Live verification

Verified category and inventory isolation, random prompt selection, real
transaction races, history retention, reset and stale-operation rejection
in ccrs_development. Applied five missing startup indexes and confirmed all
24 required indexes. Archived both dummy clients and verified session revocation.
No application fixes were required.

## CCRS-008 — Public client APIs

Added public profile, category, prompt and usage endpoints. Added opaque
selection authorization, per-IP rate limits and no-store responses. Direct
Google review access remains available for active businesses without inventory.
No schema changes. Backend typecheck, build and 86 automated tests passed.

## CCRS-008 — Live verification

Verified anonymous public QR requests, selection privacy, five-minute expiry,
concurrent consumption, stale selections and rate limits in ccrs_development.
Confirmed inventory and event counts, archived both dummy clients and revoked
the verification sessions. No application or credential changes.

## CCRS-009 — Inventory notifications

Added Super Admin notification endpoints and client warnings for low and
exhausted imported inventories. Alerts escalate, resolve and reconcile
automatically. Added partial uniqueness, history preservation and transactional
updates without changing the public response contract. Backend typecheck,
build and 101 automated tests passed.

## CCRS-FIX-004 — Startup diagnostics and reconciliation lifecycle

Resolved a port 5000 conflict with an earlier compiled server. Startup logs
now identify the failed stage and safe error details, including stack locations.
Reconciliation starts only after the HTTP listener binds. Added regression
coverage for actual port collisions, port reuse and sensitive error redaction.
Verified startup, periodic reconciliation and graceful shutdown on development.

## CCRS-009 — Final live verification, 2026-12-28

Verified the notification lifecycle, history, access controls, all five indexes,
concurrent usage, real transaction rollback and startup and periodic recovery
against ccrs_development. Archived both dummy clients, confirmed all five
alerts resolved and revoked the verification session. No code fixes required.

## CCRS-010 — Client activity and profile history

Added transactional append-only activity, optional UUID retry protection, paginated activity and import history, archived profile opt-in and current inventory, category, warning and history summaries. Existing prompt and notification histories remain separate. Typecheck, build and 110 automated tests passed with mocked database access.

## CCRS-010 — Live retry correction

Disabled version tracking on the strict activity metadata subdocument. Mongoose rollback previously tried to restore an undeclared __v and masked duplicate-key conflicts with HTTP 500. Added a regression test exercising Mongoose session rollback with mocked writes. Live verification confirmed HTTP 409, unchanged client data and no duplicate activity. Typecheck, build and 111 tests passed.
