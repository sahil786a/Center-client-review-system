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

## CCRS-011 — Admin dashboard APIs

Added protected summary, activity and inventory-alerts GET routes. Shared the existing inventory and notification calculations, grouped current-batch drafts in MongoDB and added two global activity indexes. Documented status rules and response examples. Typecheck, build and 118 automated tests passed. Live verification is pending.

## CCRS-011 — Dashboard live verification and inventory accounting

Added unavailable to dashboard summary inventory and inventory-alert rows. Unused prompts blocked by both status and category count once. Added regression coverage and replaced the confirmed unfiltered activity count collection scan with an _id index hint. Verified all three endpoints, execution plans and cleanup on ccrs_development. Typecheck, build and 120 automated tests passed. Development latency measurements are recorded in PROJECT_STATUS.md.

## CCRS-012 — Enquiry management

Added rate-limited public submission, normalized duplicate protection, protected admin listing, details, summary, status and notes endpoints, and enquiry counts in the dashboard. Added three enquiry indexes and documented the privacy and transition rules. Typecheck, build and 144 automated tests passed. Live verification is pending.

## CCRS-012 — Live verification

Verified all six enquiry endpoints, dashboard integration, unique submission protection and query plans on ccrs_development. No code changes were needed. Matching submissions across fixed ten-minute bucket boundaries can create separate records. The five-attempt limit per IP per 15 minutes is local to each server process, resets on restart and is not shared between replicas. Synthetic records and the verification session were cleaned up. Typecheck, build and all 144 automated tests passed.

## CCRS-013A — Backend security audit

Hardened production database selection for server and seed. Applied private no-store headers before admin and authentication request parsing. Added six regression cases covering the admin route matrix, private parser errors and production database boundaries. Existing API paths, payloads and status codes are unchanged. Typecheck, build and all 150 tests passed. No dependency changes were required.

## CCRS-013B — Backend integration verification

Added a reusable development-only HTTP and MongoDB runner and integration report. Verified lifecycle workflows, competing writes, real transaction rollback, simulated storage failure and startup reconciliation in an isolated process. Corrected the runner's logo URL handling. No backend code changes were needed. Synthetic client archives and session and enquiry cleanup were verified. All 150 automated tests passed.

## CCRS-013C — Load-test preparation

Added staged synthetic fixtures, mixed authenticated and public HTTP traffic, telemetry, database checks and run-scoped cleanup. Added six offline tests and included the harness in TypeScript compilation. Live testing stopped before seeding because capacity and isolation prerequisites were unavailable. No benchmark or backend optimization is claimed.

## CCRS-013C — Local load-test samples

Restricted the harness to IPv4 loopback, ccrs_loadtest and single-node rs0. Added transaction and host resource checks, executionStats for the dashboard and post-stop reconciliation when resources allow. Recorded two interrupted Stage 1 samples, including 429s and host swap pressure. No backend optimization or Atlas changes. Typecheck, build and 156 automated tests passed.

## CCRS-013C — Stage 1 retry evidence

Recorded local CPU, memory, paging and disk observations, per-endpoint p50/p95/p99, separate summary and inventory-alert execution plans, and post-stop reconciliation. Sustained swap growth interrupted the five-user run. No code, guard, index or API changes. Local cleanup independently verified.

## CCRS-013D — Backend code and documentation audit

Blocked ccrs_loadtest in production before database initialization and extended isolation regression coverage. Reconciled 41 endpoints without changing HTTP behavior. Added frontend and audit guides, clarified import compatibility and updated setup, security and deployment instructions. Typecheck, build, 156 tests in 17 suites and whitespace checks passed. No load retry. CCRS-013C remains deferred and CCRS-013 open.

## CCRS-F001 — Frontend foundation

Replaced Vite demo content with placeholder routes and a root error boundary. Integrated Tailwind v4, React Router, Query, Hot Toast, Zod and Axios with scoped credentials and CSRF headers. Removed unused Vite devtools packages. Added frontend configuration examples, architecture documentation and 28 passing Vitest tests. Authentication and feature screens remain pending.

## CCRS-F002 — Frontend design system

Added shared Tailwind tokens, form controls, status and data displays, keyboard-accessible overlays, toast styling and a development-only component gallery. Added ten component tests alongside the existing 28. No new dependencies or backend changes.

## CCRS-F003 — Super Admin authentication

Added responsive login, accessible validation, protected admin routes, safe return navigation, single-flight refresh with cross-tab coordination, GET-only bounded replay and sign-out cache cleanup. Public routes remain independent. Added 20 tests and verified the cookie lifecycle in a two-tab development browser session.

## CCRS-F004 — Admin layout and navigation

Added the collapsible sidebar, mobile drawer, header, profile and notification link to the authenticated outlet. Preserved public and login routes. Added seven navigation tests and scoped authentication assertions to page headings. No notification requests or dashboard data added.

## CCRS-F005 — Admin dashboard

Replaced the dashboard placeholder with a lazy-loaded overview of clients, prompts, inventory health, notifications and enquiries. Added separate queries with 30-second freshness, independent retries, paginated inventory alerts and activity, client profile links and Add Client navigation. Added three dashboard tests and isolated existing route tests from live dashboard traffic.

## CCRS-F006 and CCRS-F007 — Client listing and creation

Added paginated client search and status filters, profile links, validated creation, optional logo and inventory steps, explicit import confirmation and permanent QR download. Separated Create and Retry button identities to prevent a double-click from immediately retrying a failed preview. All 68 previous tests and six new client tests passed.

## CCRS-F008 and CCRS-F009 — Client profile and inventory

Replaced the client detail placeholder with editable business information, logo controls, permanent QR, service status, confirmed archive, read-only archived history and independently paginated activity and imports. Added batch-scoped category management, inventory filters, warnings, JSON preview with explicit replacement and confirmed whole-batch reset. Reused creation utilities and added nine profile tests. Updated the navigation test to wait for the active route.

## CCRS-F010 and CCRS-F011 — Notifications and enquiries

Added active and resolved alert history, client links, filtered read actions and the authenticated unread bell with visible-tab polling and deduplicated inventory toasts. Added searchable paginated enquiries, summary cards, private detail and notes editing, permitted status transitions and dashboard cache invalidation. Added six tests.

## CCRS-F012 and CCRS-F013 — Public feedback and website

Added business QR pages with optional multilingual prompts, local drafting and independent Google review access. Prompt use records no publication claim. Added responsive Home, About and Services pages, shared navigation, FAQ and validated enquiry submission. Added 13 public workflow tests.

## CCRS-F014 — Frontend integration and optimization complete

Deferred AdminGate and the public enquiry form, renamed the remaining NotFound module and fixed dialog focus restoration before unmount. Updated async form tests and integration documentation. The JavaScript entry fell from 525.55 to 398.59 kB, clearing the Vite warning.

## CCRS-FIX-005 — Flexible Google Business URL support

Preserve Google link parameters and fragments after trimming. Block known redirect paths, simplify form guidance and label the public action “Open on Google”.

## CCRS-FIX-006 — Public QR categories and prompts

Show enabled topics as selectable cards with category and language specific pages of up to five prompts. Keep Google access and personal drafting available without inventory. Unpaged API calls retain random selection.

### CCRS-FIX-006 — Simplified public interaction

Replaced the permanent editor and page navigation with expandable prompt cards and Load More. Copying customer text precedes secure prompt usage. Successful usage removes the card and opens the stored Google link. Direct Google access remains independent.

## CCRS-FIX-008 — Public question cards

Removed the inline editor. Question cards copy the original question for reference and open Google after secure usage confirmation. The direct Google link remains available.

## CCRS-FIX-009 — Public QR design

Grouped business branding, language and Google access in the header. Added logo fallback, topic icons, responsive grids, a sticky desktop sidebar and visible feedback while copying a question. The secure usage and navigation sequence is unchanged.

## Public category icons

Public feedback topics now use a shared Lucide icon resolver across industries. Exact category IDs and names take priority over whole keywords. Unrecognized topics use the same message icon without changing client data or filters.

## Frontend redesign — DigiRank360

Applied locally hosted Inter, neutral surfaces, shared control and table styles, visible focus states and reduced-motion support across marketing, login, QR and admin routes. The admin profile menu contains Sign out. Client, alert and enquiry lists use labeled cards on narrow screens.

Dashboard charts use the existing summary response. The client donut includes archived clients alongside active and inactive clients. The Total clients card retains the API total. Prompt availability and enquiry status reflect current counts. No trend or published review count is inferred. QR selection, copying, usage tracking and Google navigation retain their existing behavior.

## Homepage product walkthrough

Added seven sections after the existing hero, sticky section links, a keyboard-operated FAQ and Get Started actions that open the existing enquiry dialog. The homepage uses local Manrope, CSS and IntersectionObserver. Product illustrations use sample data and the Google review illustration starts blank.

The six industry photos in `frontend/public/landing` use the [Unsplash License](https://unsplash.com/license). Each numeric filename identifies the original at `https://images.unsplash.com/photo-{filename without extension}`. The other four WebPs are local product captures with intercepted sample responses. The demonstration QR encodes plain sample text.

## Homepage alignment and navigation

The homepage now uses a single sticky header for page links, section anchors and Get Started. Existing in-section enquiry actions remain available as Enquire. Shared content widths align the header, hero, walkthrough and footer. The walkthrough uses Plus Jakarta Sans headings and Inter body text, with viewport-height sections on desktop and stacked layouts below 1024 px.

## Homepage hero

Added a responsive QR stand and phone preview to the homepage. The five-second demo plays once and can be replayed. Reduced-motion users see the final preview. The sample chips and Continue to Google highlight are illustrative overlays on the public-page screenshot. Get Started opens the existing enquiry form and See how it works links to the process section.

## Homepage visual refinements

Kept the site header and main region mounted across page changes. The hero demo now loops automatically with an optional Pause control, alongside the independent looping customer demo. Both pause off screen and respect reduced motion. Reduced heading and body sizes, simplified the feature grid, darkened photo overlays, added a black dashboard surround and introduced subtle hover feedback.

## Shared marketing layout and accessible demos

Home, About and Services now use one parent route with a sticky header and an outlet for page content. Reduced heading sizes, removed icon backgrounds, and matched hover and keyboard feedback across the homepage. The dashboard preview has a charcoal surround. The hero highlights Open on Google for 1.5 seconds before fading into the next scan. Both looping demos include independently labelled pause and play controls, pause out of view and show a static preview under reduced motion. Enquiry submission and public QR behavior are unchanged.

## Shared marketing navigation and enquiry form

Home, About and Services share the sticky three-link header and outline Enquire button. The hero animates a ring around the Google button already in the screenshot. A reusable four-field enquiry form appears after the Home FAQ and in the marketing dialog. The dialog preserves an unfinished draft in memory across openings and switches to a bottom sheet below 640 px. The floating action docks in the footer when the inline section is visible. Submission still requires a 201 response with received set to true.

## CCRS-FIX-010 — Frontend CSS and upload controls

Aligned admin controls, dialogs, responsive navigation, charts, tables and form spacing. Tables switch to labelled rows based on available space. Add Client and Client Profile share keyboard-accessible PNG and JSON drop areas with file details, validation feedback and contained logo previews. Refined mobile QR controls and marketing footer alignment. The import confirmation, upload limits and API contracts are unchanged.

## CCRS-FIX-011 — Archived client lifecycle

Super Admins can restore an archived client as inactive, then activate it separately to reopen the original QR link. Archived profiles show the archive date, preserved unused inventory, zero public availability and both histories.

Permanent deletion requires the exact displayed client ID. A transaction removes client-owned data and records a minimal deletion audit. Logo cleanup runs after commit. See [database schema](DATABASE_SCHEMA.md#ccrs-fix-011--terminal-deletion-and-restoration) for manual retry instructions.

## CCRS-FINAL-001 — Pre-production fixes

- Retain per-client consumption across JSON replacements, including omitted and reintroduced text. Explain reset scope and reject identifiers incompatible with public usage.
- Require an HTTPS API base for frontend builds, add the Vercel SPA fallback, patch two transitive dependencies and remove landing page whitespace.
- Add regression tests and update the live race expectations, API and integration guidance, database notes and deployment checklist. See the [audit](PRE_DEPLOYMENT_AUDIT.md) for evidence and outstanding checks.

## CCRS-DEPLOY-001 — Prepare both Vercel projects

- Add the backend function, deployment configurations and the production-only Atlas target check. Share connection initialization across warm requests and retain standalone development support.
- Use GridFS for Vercel logo storage and streaming. Keep existing keys, validation and cleanup. Add an offline logo dry run with optional reference and checksum comparison, plus synthetic tests for migration planning and GridFS streams.
- Share rate counters through Atlas and persist scheduled notification reconciliation progress. Add serverless HTTP regression checks and document the two-project cutover.
