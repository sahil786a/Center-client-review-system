# Frontend integration guide

Use the API origin plus `/api/v1` and the suffix below. See the [API contract](API_CONTRACT.md) for field limits, enums, error codes and full response shapes. The browser route `/r/:publicId` belongs to the frontend. The frontend implements the public website, enquiry modal, permanent QR page and authenticated admin screens. Client details, inventory, imports, QR downloads and histories share /admin/clients/:id. See [frontend architecture](FRONTEND_ARCHITECTURE.md) for route boundaries and polling ownership.

## Endpoint inventory

All admin routes require the Super Admin access cookie. All auth POSTs and admin mutations require the configured browser Origin and `X-CSRF-Protection: 1`. Public and health requests need no credentials. The table lists success statuses.

| Method | Suffix | HTTP |
| --- | --- | --- |
| POST | `/admin/clients` | 201 |
| GET | `/admin/clients` | 200 |
| GET | `/admin/clients/:id` | 200 |
| PATCH | `/admin/clients/:id` | 200 |
| DELETE | `/admin/clients/:id` | 204 |
| POST | `/admin/clients/:id/restore` | 200 |
| DELETE | `/admin/clients/:id/permanent` | 204 |
| GET | `/admin/clients/:id/activity` | 200 |
| GET | `/admin/clients/:id/categories` | 200 |
| PATCH | `/admin/clients/:id/categories/:categoryId` | 200 |
| GET | `/admin/clients/:id/imports` | 200 |
| POST | `/admin/clients/:id/imports/preview` | 200 |
| POST | `/admin/clients/:id/imports/replace` | 200 |
| GET | `/admin/clients/:id/inventory` | 200 |
| POST | `/admin/clients/:id/inventory/reset` | 200 |
| POST | `/admin/clients/:id/logo` | 200 |
| DELETE | `/admin/clients/:id/logo` | 204 |
| GET | `/admin/clients/:id/qr` | 200 |
| PATCH | `/admin/clients/:id/status` | 200 |
| GET | `/admin/dashboard/activity` | 200 |
| GET | `/admin/dashboard/inventory-alerts` | 200 |
| GET | `/admin/dashboard/summary` | 200 |
| GET | `/admin/enquiries` | 200 |
| GET | `/admin/enquiries/:id` | 200 |
| PATCH | `/admin/enquiries/:id/notes` | 200 |
| PATCH | `/admin/enquiries/:id/status` | 200 |
| GET | `/admin/enquiries/summary` | 200 |
| GET | `/admin/notifications` | 200 |
| PATCH | `/admin/notifications/:id/read` | 204 |
| PATCH | `/admin/notifications/read-all` | 200 |
| GET | `/admin/notifications/summary` | 200 |
| GET | `/assets/logos/:key` | 200 |
| POST | `/auth/login` | 204 |
| POST | `/auth/logout` | 204 |
| GET | `/auth/me` | 200 |
| POST | `/auth/refresh` | 204 |
| GET | `/health` | 200 |
| GET | `/health/ready` | 200 |
| GET | `/public/clients/:publicId` | 200 |
| GET | `/public/clients/:publicId/categories` | 200 |
| GET | `/public/clients/:publicId/prompts` | 200 |
| POST | `/public/clients/:publicId/prompts/:promptId/use` | 204 |
| POST | `/public/enquiries` | 201 |

## Session and transport

Use a single configured API origin. The admin frontend must match CORS_ORIGIN exactly. Keep the browser app and API same-site, including the scheme. For local work use localhost for both. Production requires HTTPS. The browser supplies Origin and multipart boundaries. Send only documented headers.

```js
const api = "http://localhost:5000/api/v1"
const login = await fetch(api + "/auth/login", {
  method: "POST", credentials: "include",
  headers: { "Content-Type": "application/json", "X-CSRF-Protection": "1" },
  body: JSON.stringify({ email, password })
})
if (login.status === 204) {
  const me = await fetch(api + "/auth/me", { credentials: "include" })
  if (me.ok) showAdmin((await me.json()).admin)
}
```

- Include credentials on every admin and auth call. Login returns no tokens in JSON. Cookies are HttpOnly, SameSite=Strict and Path=/. Production adds Secure and prefixes access and refresh with `__Host-`. Keep credentials out of storage, URLs and logs.
- On bootstrap read `/auth/me`. Example response `{"admin":{"id":"super-admin","email":"admin@example.org","role":"SUPER_ADMIN"}}`.
- Access lasts up to ten minutes. On protected-route 401, serialize one POST to `/auth/refresh` across tabs with the CSRF header and no body. Rotation keeps the original seven-day deadline. Reusing a refresh token revokes the session. After 204 confirm the profile and retry only a rejected admin GET once. Never automatically replay a mutation. Check current state before asking for a new submission. A refresh 401 returns to login. Connectivity failures require retry and do not prove session expiry. Logout via POST with the same header, then clear private UI state.

The React app handles these steps in src/features/auth. Use the shared api client for admin requests. Do not install additional refresh interceptors. On /admin/login, authenticated visitors return to an allowlisted internal destination or /admin/dashboard. Session checks run only under /admin. Web Locks coordinate rotations across same-origin tabs. If unavailable, sign in again on access expiry. BroadcastChannel communicates session changes where supported. No password or token is persisted by frontend code.

## Dashboard and clients

Load summary cards first, with independent loading and retry states for activity and alerts. Summary groups are clients, inventory, inventoryClients, notifications and enquiries. Active notifications alone count toward badges. Critical and unread overlap. Inventory totals exclude archived and historical batches. Used plus available plus unavailable equals total. Inactive clients and disabled categories block unused inventory. Show NOT_IMPORTED separately from EXHAUSTED.

Lists use page and limit (defaults 1 and 20, maximum limit 100). Example empty result `{"clients":[],"pagination":{"page":1,"limit":20,"total":0,"pages":0}}`. Reset page on filter changes. Search clients by owner, business or human clientId. Use status=ARCHIVED for archives. Dashboard activity accepts action. Alerts prioritize exhausted inventory.

Create a client with POST and the following JSON.

```json
{"ownerName":"Example Owner","businessName":"Example Cafe","googleReviewUrl":"https://g.page/r/Example_ID/review"}
```

Read `client.id` from the 201 response for admin paths. Display clientId as a reference. Keep publicId for QR use. PATCH changed creation fields only. Send `{"status":"INACTIVE"}` or ACTIVE to the status route. Refetch details after edits for inventory, importSummary, latestActivity and inventoryWarning. Confirm before DELETE. Archived details require includeArchived=true and remain read-only except for restore and permanent deletion. Restore to INACTIVE and refetch the profile and histories. Show unused as total minus used and public availability as zero during archival. Require the exact displayed clientId in the permanent DELETE JSON body. Wait for 204 before clearing profile, history, QR and public caches and returning to All Clients. Refresh client lists, dashboard and notifications for either operation. Dashboard activity accepts CLIENT_RESTORED.

For tracked client mutations generate one UUID Idempotency-Key per operation. Reuse it only for that operation's retries. After a conflict or uncertain result reconcile current state and history before retrying.

## Logos, QR and inventory

- Submit a FormData part named logo containing a static PNG (2 MiB, 2048 × 2048 maximum). Leave Content-Type to the browser. Keep showing the previous image until success. Resolve a non-null logoUrl against the API origin. DELETE removes it. Use a fallback for missing images.
- Fetch QR with credentials, check success before converting to a Blob, save as client-qr.png and revoke the object URL. The 1024 × 1024 PNG encodes client.publicUrl. Never construct the destination from the business name.
- Use one FormData part named file for the [JSON contract](JSON_IMPORT_FORMAT.md), maximum 10 MiB. Preview is read-only. Show validRecords, categoryCounts, duplicates and errors even on HTTP 200. Require valid=true, a previewDigest and explicit replacement approval. Resend identical bytes with X-Import-Confirmation set to REPLACE and X-Preview-Digest set to that digest. Re-preview on file change or stale state. A successful replacement returns batchId, recordCount, categoryCounts and outcome.
- Filter categories and inventory with category and language. Use short URL-safe category IDs. Encode path segments. PATCH a category with the current batchId and name or enabled or both. A null batchId means no import. After explicit confirmation POST `{"batchId":"67aa00000000000000000002","epoch":0,"confirm":"RESET"}` using the current values. Reset affects the entire active batch even when the screen is filtered. Refresh counts, alerts and history after mutations.

## History, notifications and enquiries

- Client activity accepts action. Imports accept outcome. Both accept ISO timestamps from (inclusive) and to (exclusive) and include archives. Use pagination and render timestamps in the viewer's locale.
- Notifications accept clientId (internal id), severity, status and readStatus. Use status=ACTIVE for current warnings. PATCH read with no body. Confirm read-all scope using clientId, severity or status query filters. Unfiltered read-all includes resolved history. Reading does not resolve an alert.
- Submit public enquiries without cookies. Example body `{"name":"Example Visitor","email":"visitor@example.org","contactNumber":"+12025550123","description":"Please explain the service."}`. Show a generic acknowledgement on 201 `{"received":true}`. Identical submissions in the same fixed ten-minute window share this response. No public lookup exists.
- List admin enquiries with search and status. Fetch detail for description and private notes. PATCH notes with `{"adminNotes":"Follow up tomorrow"}` or an empty string value to clear. PATCH status from NEW to CONTACTED or CLOSED, or CONTACTED to CLOSED. Refresh list, summary and dashboard after changes.

## Public QR and error states

Use credentials omit from PUBLIC_FRONTEND_URL or CORS_ORIGIN. Resolve the UUID in the QR route. Example profile `{"businessName":"Example Cafe","logoUrl":null,"googleReviewUrl":"https://g.page/r/Example_ID/review","availability":"DIRECT_ONLY"}`. Show Google access for every active client regardless of prompts or sentiment.

For every active client load enabled categories, optionally filtered by language (english, hindi or hinglish). Request prompts with category, optional language and page (starting at 1). Use hasMore for Next and reset page when filters change. Display zero to five choices. Only when a customer uses one, POST its usageToken in JSON to the matching promptId path within five minutes. Keep the token in memory. Discard expired or stale selections on 403 or 409. Never automatically retry usage. Encourage genuine feedback. Usage and Google navigation provide no publication evidence.

Keep private and mutable responses out of service worker caches. Cancel stale list requests, distinguish loading from empty arrays and disable duplicate submits. Never parse JSON on 204. Render text as plain text. Use error.code and error.requestId for support.

| HTTP | UI action |
| --- | --- |
| 400, 413, 415, 422 | Correct input, size or encoding and preview again where applicable |
| 403 admin | Check role, Origin and CSRF header |
| 404 | Show unavailable or missing record |
| 409 | Reload current state before a new decision |
| 429 | Pause retries and show a cooldown |
| 503 CLIENT_UNAVAILABLE | Show inactive page and retain the same QR route for later |
| Other 5xx or network failure | Offer manual read retry and reconcile writes before resubmitting |

## Integration checks for future changes

- Use a separate anonymous browser context for public QR and website requests. Verify direct Google access, explicit prompt use and local draft handling. Do not click through or submit a Google review during verification.
- On a dedicated synthetic client, check the PNG download, inventory delta, matching alert, confirmed reset, service status and read-only archive. Keep synthetic enquiry cleanup scoped to its unique identity. Revoke setup sessions.
- Check navigation, form labels, dialog focus and page overflow at 360, 390, 768, 1024 and 1440 CSS pixels. Wide tables should scroll within the named table region. Escape should close a dialog and restore focus to its trigger.
- Keep private responses and session credentials out of browser storage. Verify logout clears private Query data and protected reloads return to login. Validate credentialed CORS, cookies and CSRF again on the intended deployment origins.

## CCRS-F014 local verification

The production build's minified JavaScript entry decreased from 525.55 to 398.59 kB (167.64 to 123.36 kB gzip). CSS stayed at 27.07 kB. The admin gate and public enquiry form now load separately. These measurements cover the entry chunk only. The 500 kB warning cleared without changing the limit.

Chrome checked login, dashboard, client creation, QR, profile, alerts, reset dialog, website and enquiry views at all five widths above. Checks covered viewport and dialog overflow, table containment and programmatic labels. Keyboard checks covered the mobile drawer and public enquiry dialog, including Tab and Escape focus restoration. These were local browser checks, not a full accessibility certification.

## Outstanding production requirements

- Complete the deferred [CCRS-013C performance plan](LOAD_TEST_REPORT.md) on adequate isolated hardware.
- Verify production database permissions, backup restoration and durable logo storage.
- Confirm HTTPS, real proxy client addresses, shared rate enforcement, cookie behavior, CORS, log redaction and route fallback on the deployment hosts. See the [deployment guide](DEPLOYMENT_GUIDE.md) and [security audit](SECURITY_AUDIT.md).

## CCRS-FINAL-001 import behavior

Show preview errors for invalid identifiers per [JSON import format](JSON_IMPORT_FORMAT.md#browser-compatibility). Refresh inventory after replacement. Matching used text stays consumed regardless of the uploaded false flag. Explicit reset also releases consumption restrictions for future imports. Routes and response shapes are unchanged.

## CCRS-DEPLOY-001 hosting

The frontend continues to use 41 versioned API routes. Build with the HTTPS API subdomain under the same site as the SPA. The Vercel-only GET /api/internal/reconcile is reserved for the scheduler. Never put its bearer secret in browser configuration. See the [two-project settings](DEPLOYMENT_GUIDE.md).
