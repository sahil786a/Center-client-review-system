# CCRS-013D — Final backend audit

**Complete for code and documentation review.** The backend is ready for frontend integration against the documented contracts. Production approval remains open. CCRS-013C is deferred and CCRS-013 remains open.

## Findings and decisions

| Area | Evidence and disposition |
| --- | --- |
| Database isolation | A mocked effective database name reproduced production acceptance of ccrs_loadtest. The server and seed guard now disconnect before explicit initialization for that target in any case. Added lowercase and uppercase cases to the existing regression test. Other arbitrary database names still require deployment verification. |
| Types and dependencies | TypeScript with noUnusedLocals and noUnusedParameters passed. A static scan of 47 backend source files found references to all direct runtime dependencies and no runtime import cycle in the scanned graph. No package removal justified. PNG validation resolves pngjs through qrcode. Recheck that dependency path on upgrades. |
| Module boundaries | Dashboard reuses inventory, notification and enquiry services. Separate public, list and detail projections constrain exposure. Keep distinct validators for multipart, public and admin requests. No broad consolidation or naming changes warranted. |
| Authorization and scope | Admin routers require authentication and Super Admin authorization. Cookie mutations check Origin and CSRF. Client operations use internal IDs, inventory uses the current batch and public access resolves immutable publicId. Archived history is read-only. Inactive public access returns 503. |
| Writes and queries | Reviewed transaction boundaries, active batch and epoch checks, unique event and notification constraints, activity retry keys and chronological pagination. Database transactions do not cover logo storage. Reconciliation is asynchronous and dashboard counts may precede alert updates. Index existence and query performance were not remeasured. |
| Errors and lifecycle | Checked Express async handlers, sanitized error envelopes, request IDs, startup failure handling, reconciliation and shutdown. Some unused inputs are ignored. Clients should send only documented fields. |
| Identifier compatibility | Import identifiers are not length-bounded individually. Public categories have a 256-character limit. Long draft IDs can exceed the encoded usage token limit. Use short IDs as documented in [JSON import format](JSON_IMPORT_FORMAT.md). Changing acceptance rules requires an explicit contract decision. |

## Contract reconciliation

Checked router mounts and registrations against the [API contract](API_CONTRACT.md) and [frontend inventory](FRONTEND_INTEGRATION_GUIDE.md). The 41 explicit method/path pairs comprise 22 GET, 10 POST, 7 PATCH and 2 DELETE. Implicit HEAD, CORS preflight and the browser landing page are excluded.

| Group | Count | Checks |
| --- | ---: | --- |
| Health and auth | 6 | Readiness, session cookies, rotation, login validation, no-body successes |
| Admin clients including imports and history | 17 | Identifier types, archived access, profile fields, multipart limits, confirmation headers, QR binary, filters and conflicts |
| Dashboard and notifications | 7 | Counters, paging, active versus historical alerts and read scope |
| Admin enquiries | 5 | Search, status transitions, summaries and private detail fields |
| Public QR, logo and enquiry | 6 | Anonymous requests, asset paths, availability, selection expiry, errors and acknowledgement |

Corrected missing probes, auth scope, client publicUrl and archive defaults, import limits and obsolete internal-only selection guidance. No HTTP contract changed. Setup and deployment documentation now separates runtime, seed and isolated test configuration.

## Verification and release decision

Backend typecheck, build, 156 tests across 17 suites and git diff --check passed. The isolation regression failed before the guard change and passed afterward. These were local automated checks. No live database verification, fresh install, browser trial, load retry or deployment was performed in this audit.

Before release, verify database grants, proxy identity, rate enforcement, HTTPS cookies, log redaction, persistent storage and restore drills using the [deployment guide](DEPLOYMENT_GUIDE.md) and [security audit](SECURITY_AUDIT.md). Complete the [deferred performance plan](LOAD_TEST_REPORT.md) on adequate isolated hardware. The earlier [integration report](INTEGRATION_TEST_REPORT.md) remains separate evidence.
