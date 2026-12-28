# CCRS-013A — Backend security audit

## Scope and decision

The reviewed working tree includes the backend through CCRS-012. This is a defensive control review with local regression tests, dependency advisory checks and repository hygiene checks. CCRS-013A is complete. Production approval and the rest of CCRS-013 remain open.

No live database checks, account changes, deployment, penetration testing or load testing were performed for this audit. Existing live verification records are historical evidence only. The results below distinguish verified implementation behavior from deployment assumptions.

## Findings and disposition

| Severity | Finding | Evidence and disposition |
| --- | --- | --- |
| Critical | None confirmed | The review does not establish absence of unknown issues. |
| High | Database privileges need production sign-off | SECURITY_RULES.md records a development account with broader access. Current Atlas grants were not inspected. Do not reuse that account in production. Require a dedicated identity, restricted network access and evidence of effective permissions before deployment. |
| Medium | Production database selection | **Fixed.** The shared connection guard previously accepted the development database in production. Server and seed now disconnect before explicit initialization for ccrs_development, test, admin, config and local, case-insensitively. Confirm the exact intended production name separately. Other arbitrary names are not allowlisted. |
| Medium | IP limits depend on deployment topology | **Open.** Express currently uses the socket peer. Confirm trusted proxy addresses and forwarding behavior before using proxy-derived IPs. Process-local counters reset on restart and are independent per replica. Require coordinated edge limits for multi-instance deployment. |
| Medium | Local logos require durable storage | **Open.** Local files are outside MongoDB transactions. Verify persistent storage, synchronization across replicas, restore procedures and orphan cleanup before relying on these assets in production. |
| Low | Cache policy on early private errors | **Fixed.** Some unauthenticated and malformed JSON responses were produced before route cache middleware. The admin and auth prefixes now set private, no-store before parsing and authorization. No cached personal data was observed. |
| Informational | Enquiry duplicate window | The unique submission key covers one fixed ten-minute bucket. Identical submissions across bucket boundaries can be accepted separately. Key rotation also changes the derived key. |
| Informational | Refresh concurrency | Concurrent refreshes can cause session revocation under the replay policy. Clients should serialize refresh and require a fresh login after revocation. |

## Controls reviewed

### Authentication and authorization

- The seed validates the singleton admin, requires at least 15 password characters, and uses bcrypt cost 12 with a 72-byte maximum. Insert-only upsert preserves existing credentials. Keep seed credentials out of the long-running server environment. See [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
- Access and refresh JWTs use an explicit HS256 allowlist, issuer, audience, expiry, singleton subject and session ID. Access lasts at most ten minutes. Refresh rotation preserves the original seven-day deadline. A conditional hash update selects one winner. Reuse revokes the session. Logout deletes it. Access middleware checks server-side session expiry independently of TTL cleanup.
- Cookies are host-only, HttpOnly, SameSite Strict, path /. Production adds Secure and the __Host- prefix. Development allows local HTTP. Require HTTPS and same-site admin/API hosting in production. Verify actual browser cookie behavior against the deployed hosts. See [MDN cookie requirements](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie).
- The regression matrix in backend/tests/integration/auth.test.ts exercises every declared admin method and path with a missing session and a non-admin role. Every mutation is also checked for missing CSRF header and an unapproved Origin with a valid session. Existing auth tests cover login, refresh, logout and profile separately.

| Admin route group | GET | POST | PATCH | DELETE |
| --- | ---: | ---: | ---: | ---: |
| Clients, history, inventory, imports, QR and logos | 7 | 5 | 3 | 1 |
| Dashboard | 3 | 0 | 0 | 0 |
| Notifications | 2 | 0 | 2 | 0 |
| Enquiries | 3 | 0 | 2 | 0 |
| Total | 15 | 5 | 7 | 1 |

### Data boundaries and privacy

- One Super Admin has cross-client management access by design. Tenant-specific queries use validated client references. Category and draft access also binds the active batch. Usage and reset check the inventory epoch. History reads retain previous batches. Dashboard and notifications are intentional admin aggregates. Enquiries have no tenant reference.
- Inactive clients remain manageable. Their public QR endpoints return 503 and inventory availability is suppressed. Archived clients reject normal mutations and public access. Admin history and opted-in archived detail remain readable. A linked logo is a public asset for a non-archived client, including an inactive client.
- Public DTOs omit admin, owner and internal inventory references. Prompt selection uses a five-minute authorization bound to the public client and prompt handle. Usage is conditional and preserves event history. Prompt use does not establish publication of a Google review.
- Public enquiries return a generic acknowledgement with no lookup route. Notes and full descriptions are private. Enquiry search and API request bodies must stay out of infrastructure logs.

### Input, files and API controls

- Reviewed explicit DTOs, Zod schemas, ObjectId and UUID validation, bounded pagination, escaped literal search and server-selected update fields. Inputs used for database selectors come from parsed fields. Unknown-field handling is endpoint-specific. Routes that consume no query or body can ignore extra input. No new rejection rules or response body changes were introduced.
- General JSON is bounded at 100 KiB, prompt use at 10 KiB and enquiries at 16 KiB. Imports accept one JSON file up to 10 MiB. UTF-8 decoding, depth limits, unsafe key rejection, strict structures, category references, record totals and normalized duplicates are checked before replacement. Preview and confirmation stay bound to the client and file.
- Logo handling limits a single PNG to 2 MiB and dimensions to 2048 per side. It checks filename, MIME, signature, chunk integrity and bounded decompression before re-encoding. Generated keys are validated again at storage access. Local creation uses exclusive writes with mode 0600 and reads disallow following the final symlink. Restrict directory ownership and keep uploads outside any static web root.
- Helmet, explicit CORS origins, cookie parsing and server-generated request IDs are enabled. Credentialed admin CORS is restricted to the configured origin. Origin plus the CSRF header protects admin writes. Public enquiry and prompt routes use independent limits. CORS is not an authorization control.
- HTTP serializers retain request ID, method and response status. Unexpected errors use generic API responses. Startup diagnostics are sanitized. Tests cover malformed payloads and sensitive log content. Verify reverse proxy and monitoring logs independently.
- Current per-process IP limits are 10 login attempts and 5 enquiry submissions per 15 minutes. Public client traffic has a 60 per minute limit with tighter 10 selection and 15 usage limits. These controls do not measure fleet-wide traffic.

### Database integrity

- Automatic collection and index creation is disabled on connect. Database names are checked before server and seed initialization. Development requires ccrs_development. All environments refuse the legacy target. The production guard adds the exclusions above.
- Reviewed client and batch scoping, transaction boundaries, conditional updates and unique indexes for client identifiers, batch drafts and content, prompt usage per epoch, one active alert per client, activity retry keys and enquiry submission keys. Reconciliation handles missed alerts. Mongoose activity hooks reject edits and deletion. Application-level append-only rules require matching database privileges.
- Use a transaction-capable deployment with verified database TLS. Grant only necessary collection actions. Permit activity reads and inserts without activity updates or deletes. Account for startup index creation, auth session deletion, inventory replacement and the seed workflow. Separate provisioning and seed access where possible. Validate the deployment role against actual startup requirements and exclude unrelated databases. See [MongoDB role-based access](https://www.mongodb.com/docs/manual/core/authorization/).

## Dependency and repository evidence

- Backend npm audit --omit=dev and npm audit --include=dev both exited 0 with zero known advisories at every severity. No packages or lockfiles changed. Results reflect registry data available at audit time.
- Checked five locally reachable commits, 137 text blobs, commit messages, staged content and changed backend files for credential-like URIs, private key markers, provider tokens, JWTs, selected assignments and bcrypt hashes. One URI match was a synthetic startup-error test fixture. No genuine credential was confirmed. No sensitive environment or key filenames were found in reachable tracked history.
- This was a pattern-based scan. Binary content, generated trees, lockfile contents, remote-only refs, unreachable objects and externally stored secrets were outside the content scan. No actual environment values were printed.
- Git ignore checks covered environment variants, runtime uploads, dependencies, logs, builds and coverage. The tracked environment template remains available. Keep private keys and secret exports outside the checkout.

## Release evidence still required

1. Verify production-only MongoDB identity, grants, TLS, intended database name, replica topology and backups. Do not supply a broad shared account.
2. Explicitly set NODE_ENV=production. Supply exact HTTPS CORS_ORIGIN and PUBLIC_FRONTEND_URL origins and a randomly generated JWT_SECRET with at least 32 bytes of entropy. The validator checks minimum string length, not randomness. Keep secrets in a protected store.
3. Verify TLS termination, same-site cookies, no-store propagation, edge request limits and trusted network boundaries. The trusted proxy must overwrite incoming forwarding headers. Do not enable blanket proxy trust. Follow [Express proxy guidance](https://expressjs.com/en/guide/behind-proxies/).
4. Validate durable upload storage, restricted access, backup restoration and deployment-specific log redaction. Confirm retention rules for enquiries and audit records.

## Verification

The new tests reproduced the database-selection and early-cache gaps before correction. After correction, npm run typecheck and npm run build passed. npm test -- --maxWorkers=2 passed 150 tests across 16 suites, including the previous 144. Supertest used loopback and mocked database access. Production infrastructure and live permissions were not tested.
