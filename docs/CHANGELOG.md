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
