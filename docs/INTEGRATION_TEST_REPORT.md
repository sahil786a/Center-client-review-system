# CCRS-013B — Backend end-to-end integration

## Scope and reproduction

Completed against the running development API and ccrs_development. Before writes, the driver confirmed the effective database name, answered a ping and reported no active clients or active alerts. The existing listener started after the latest backend source edits and returned the expected private 401 response. Health and readiness both returned 200. Login sessions and newly created client IDs were independently matched in the dedicated database.

Run from backend with the latest local server, development credentials, a transaction-capable database, and no other active clients or active alerts. Use an idle development window so other writers do not change the baseline during verification.

```sh
node --env-file=.env --import tsx scripts/verify-integration.mjs
```

The script performs real writes, retains archived synthetic client history, and removes only its own exact synthetic enquiry. It uses random run identifiers, makes public calls without cookies, and starts isolated child processes on ephemeral loopback ports for failure recovery. It does not add routes to the API. Observe the process-local login and public request budgets between runs.

## Results

| Scenario | Observed result |
| --- | --- |
| 1. Client lifecycle | Login 204, creation 201, logo upload and retrieval 200, import preview and confirmation 200, QR download 200 at 1024 × 1024, public profile, categories and prompts 200, use 204. Initial history contained creation, logo upload and import. At first use the dashboard and MongoDB agreed on 101 total, 1 used and 100 available. |
| 2. Inventory and notifications | No alert at 101. The same LOW alert tracked 100 then 99. After marking it read, disabling a category left one available prompt. Using it escalated the same record to unread CRITICAL at zero. The dashboard showed 3 used and 98 unavailable. Re-enabling and resetting restored 101 and resolved the alert. Replacement with 3 available created the appropriate LOW state. Both import records and four first-batch events survived. |
| 3. Service controls | Deactivation returned 200 and public access 503. Six unused prompts became unavailable. Reactivation returned 200 with identical QR bytes and restored public identity. Archive returned 204. Public lookup and reactivation returned 404. Authorized archived detail and history returned 200, anonymous history 401. A selection submitted to the other client returned 403. The second client's history and imports remained independent. |
| 4. Concurrency | Simultaneous use of one selection returned 204 and 409 with one usage event. Competing replacements returned 200 and 409 with one successful activity. The winning inventory contained five prompts. In both usage versus replacement and usage versus reset, usage committed first with 204, the mutation succeeded with 200 and subsequent stale use returned 409. The settled batch contained six available prompts, zero used and one active alert. |
| 5. Authentication | Invalid authorization 401, login and refresh 204, profile 200. Refresh replay returned 401 and revoked the rotated session in MongoDB. Protected access returned 401. A fresh login supported the remaining scenarios. Logout returned 204 and subsequent dashboard access 401. Private no-store headers were checked on authenticated and rejected calls. |
| 6. Enquiries | Two identical public submissions returned generic 201 responses and one stored row. Public detail returned 404 and anonymous admin detail 401. Authorized detail, CONTACTED, private notes and CLOSED returned 200. Admin and dashboard counts matched the expected changes at each step and returned to baseline after cleanup. |
| 7. Failure recovery | An injected storage error returned 500 and the original logo remained readable. Invalid JSON returned 400. A real unique-index conflict returned 409 and rolled back the replacement. A fresh isolated application process returned readiness 200 and startup reconciliation repaired a deliberately stale synthetic alert. |

## Evidence and limits

- The rollback test reused a synthetic activity key during replacement. The real database rejected the duplicate activity insert. Snapshots of the client, categories, drafts, notifications, usage events and activity matched before and after the aborted operations. An import conflict record remained by design. No database outage, cluster failpoint or topology change was used.
- Storage failure was simulated through the existing provider interface. The restart test stopped the isolated app and started a fresh process with the real startup reconciliation service. The runner observed its notification update command and verified the original alert ID and corrected count. The shared development server stayed running.
- Dashboard checks used independent MongoDB counts for client inventory, category availability, classifications and active notifications. Final checks found no duplicate usage keys or activity retry keys. Across both attempts there were five successful import batches and two conflicts. No pending import remained.
- The concurrency results describe observed orderings. They do not guarantee every scheduling order or production throughput. No load testing was performed.
- CCRS-013A production database selection was covered by the automated isolation tests with mocked connection names. No production or legacy connection was attempted.

## Cleanup and verification

The initial attempt duplicated the API prefix when fetching the returned logo URL. The runner was corrected and rerun successfully. No backend defect was confirmed. Both attempts archived their two synthetic clients and revoked their sessions. Final read-only checks confirmed all four clients archived without linked logos, no remaining runtime PNGs, no synthetic enquiries, no active test alerts and inventory restored to baseline. Archived history remains intentionally. The child processes exited and no temporary files were needed.

Typecheck, build and script syntax checks passed. All 150 automated tests across 16 suites passed with loopback permission after the sandbox initially denied socket binding. These automated tests are separate from the live results above.

Only CCRS-013B is complete. The overall CCRS-013 milestone remains open. Production requirements in [SECURITY_AUDIT.md](SECURITY_AUDIT.md) still apply.
