# Backend API contract

See the [41-route inventory](FRONTEND_INTEGRATION_GUIDE.md) for paths relative to `/api/v1`. Successful JSON reads return 200 unless specified. A 204 has no body. The default JSON parser allows 100 KiB. Public routes and multipart uploads have separate limits below. Expect 400 for malformed JSON, 413 for excess bytes and 415 for unsupported JSON charset or encoding. Unexpected server errors return a generic 500.

Example error envelope for an unavailable database

```json
{"error":{"code":"DATABASE_UNAVAILABLE","message":"Database unavailable","requestId":"example-request-id"}}
```

## CCRS-002 — Health

- `GET /api/v1/health` returns 200 with `{"status":"ok"}`.
- `GET /api/v1/health/ready` returns 200 with `{"status":"ready"}` when Mongoose reports a connected state and 503 DATABASE_UNAVAILABLE otherwise.

Both probes are unauthenticated. Readiness does not run a transaction.

## CCRS-003 — Super Admin authentication

Login accepts only email (trimmed, lowercased, maximum 254 characters) and password (nonempty, maximum 72 UTF-8 bytes). Login is limited to ten attempts per IP per process per fifteen minutes. Access lasts up to ten minutes within a fixed seven-day refresh session. Cookies access and refresh are HttpOnly, SameSite=Strict and Path=/. Production adds Secure and the __Host- name prefix.

All authentication POST requests require the configured Origin and `X-CSRF-Protection: 1`.
Use credentialed browser requests and JSON bodies. The server sets HttpOnly
cookies on login and refresh. Successful mutations return 204 with no body.

| Route | Input | Result |
| --- | --- | --- |
| POST /api/v1/auth/login | email and password | Creates a session |
| POST /api/v1/auth/refresh | Empty body or {} | Rotates both cookies |
| POST /api/v1/auth/logout | Empty body or {} | Revokes the refresh session and clears cookies |
| GET /api/v1/auth/me | Access cookie | Returns admin with id, email and role |

Errors use the existing error envelope with code, message and requestId.
400 indicates an invalid body, 401 invalid credentials or session, 403 failed
origin, CSRF or role checks, and 429 too many login attempts.
Serialize refresh requests across tabs. Replaying an old refresh revokes the session.

## CCRS-004 — Super Admin clients

All routes under `/api/v1/admin/clients` require a Super Admin access cookie.
POST, PATCH and DELETE also require the configured Origin and
`X-CSRF-Protection: 1`. Use JSON except for multipart uploads. The path parameter
`:id` is the 24-character MongoDB ObjectId returned as `id`.

| Method and relative path | Input | Response |
| --- | --- | --- |
| POST / | ownerName, businessName, googleReviewUrl | 201 with client |
| GET / | Optional page, limit, search, status | 200 with clients and pagination |
| GET /:id | Optional includeArchived=true or false | 200 with client |
| PATCH /:id | At least one creation field | 200 with client |
| PATCH /:id/status | status of ACTIVE or INACTIVE | 200 with client |
| DELETE /:id | None | 204 after archiving |
| POST /:id/restore | None | 200 with `{client}` in INACTIVE status |
| DELETE /:id/permanent | JSON `{"clientId":"CL-…"}` | 204 after permanent deletion |

Owner and business names are trimmed with limits of 120 and 160 characters.
The Google Review URL accepts HTTPS links up to 2,048 characters after trimming.
Allowed hosts are `g.page`, `google.com`, `www.google.com`, `google.co.in`,
`www.google.co.in`, `search.google.com`, `maps.google.com`, `maps.app.goo.gl`,
`goo.gl` (only `/maps/<link>`), `share.google` and `business.google.com`.
Credentials, nonstandard ports and known redirect paths are rejected. Query
parameters and fragments are preserved. No Place ID or review fragment is
required. The server does not resolve links. Google may open a listing or
search results instead of a review composer. Validation checks
link format only. Send only documented fields. Validated objects reject unknown keys. Unused inputs may be ignored.

A client contains id, clientId, publicId, ownerName, businessName, slug,
googleReviewUrl, logoUrl, publicUrl, status, createdAt, updatedAt and deletedAt.
New clients are ACTIVE with null logoUrl and deletedAt. Renaming regenerates
the slug and preserves both generated identifiers.

Lists use newest-first ordering with an id tie-breaker. Page defaults to 1
(maximum 100000), limit to 20 (maximum 100). Pagination includes page, limit,
total and pages. Search matches literal case-insensitive substrings in ownerName,
businessName or clientId (up to 100 characters). Archived clients appear only
with status=ARCHIVED. ACTIVE and INACTIVE filters are also supported.

Invalid inputs return 400. Missing or archived targets return 404 for default details
and ordinary mutations. See CCRS-010 for authorized archived reads. Exhausted identifier retries return 409. Authentication and
authorization failures return 401 and 403 respectively.

## CCRS-005 — Client logos and QR downloads

Client responses include `publicUrl`, built as `PUBLIC_FRONTEND_URL/r/:publicId`.
Existing admin authentication, Origin and CSRF rules apply under
`/api/v1/admin/clients`. IDs in these management paths are MongoDB ObjectIds.

| Method and path | Request | Success |
| --- | --- | --- |
| POST /:id/logo | multipart/form-data with one file named logo | 200 with updated client |
| DELETE /:id/logo | Empty | 204, logoUrl becomes null |
| GET /:id/qr | No body | 200 image/png attachment named client-qr.png |

Upload a static PNG up to 2 MiB and 2048 × 2048 pixels. Use a filename starting
with an ASCII letter or digit, followed by up to 119 letters, digits, spaces,
underscores or hyphens and a .png extension. Invalid uploads return 400, excess
bytes 413 and concurrent logo changes 409. Missing or archived clients return
404 for valid requests.

The nullable logoUrl is an API-relative path. Public GET requests to
`/api/v1/assets/logos/:key` return image/png for a currently linked logo or
404 for missing, detached or archived assets. No session is required.

The downloadable QR is a 1024 × 1024 PNG with a four-module margin and level H
error correction. Its destination stays fixed through client edits. The frontend must implement the landing page using the CCRS-008 APIs.

## CCRS-006 — Inventory imports

Both POST routes require an authenticated Super Admin, the configured Origin
and `X-CSRF-Protection: 1`. Use multipart/form-data with a single `file` part
of type application/json. Use a simple .json filename starting with a letter
or digit and containing only ASCII letters, digits, spaces, underscores or
hyphens before the extension (up to 120 characters). See the
[JSON contract](JSON_IMPORT_FORMAT.md) for the 10 MiB file limit and schema.

1. POST `/api/v1/admin/clients/:id/imports/preview` with the client's internal
   ObjectId. A 200 response includes valid, totalDrafts, validRecords,
   categoryCounts, duplicates, errorCount, errors and previewDigest. No writes
   occur. Inspect valid before proceeding. Invalid files receive no usable
   digest. If the envelope fails validation, totalDrafts is null.
2. After explicit approval, POST `/api/v1/admin/clients/:id/imports/replace`
   with identical file bytes, `X-Import-Confirmation: REPLACE` and the
   previewDigest in `X-Preview-Digest`. A 200 response contains batchId,
   recordCount, categoryCounts and outcome SUCCEEDED.

Preview and replacement enforce the [identifier limits](JSON_IMPORT_FORMAT.md#browser-compatibility). Replacement preserves consumed normalized text for this client even across intervening batches. A changed draft ID or false flag cannot release it.

Category counts include zero-count categories and use categoryId and count.
Duplicates count later records with a repeated draft ID or normalized text
once per record. Errors contain a zero-based field path and code. The first
100 are returned alongside the full error count.

Invalid uploads, unsafe keys, malformed JSON and missing explicit confirmation
return 400. Authentication and authorization failures return 401 or 403.
Archived or missing clients return 404. Missing or stale digests and concurrent
changes return 409 and require a new preview. Oversized files return 413.
A confirmed file that fails revalidation returns 422.

## CCRS-007 — Categories and inventory

All paths below are relative to `/api/v1/admin/clients/:id`. Use the internal
client ObjectId and a Super Admin access cookie. PATCH and POST require JSON,
the configured Origin and `X-CSRF-Protection: 1`.

| Method and path | Request | HTTP 200 response |
| --- | --- | --- |
| GET /categories | Optional category and language query parameters | batchId, epoch, categories |
| PATCH /categories/:categoryId | batchId and at least one of name or enabled | batchId, categoryId, name, enabled |
| GET /inventory | Optional category and language query parameters | batchId, epoch, total, used, available, state, categories |
| POST /inventory/reset | batchId, epoch and confirm equal to RESET | batchId, new epoch and resetCount |

Use the current batchId and integer epoch from the GET responses. The epoch
starts at zero. Without an import, batchId is null, counts are zero and
categories is empty. Use the exact imported category identifier, URL-encoded
in the path. Language accepts english, hindi or hinglish. Filtering applies
to both the counts and summary. Categories with no matching drafts remain
visible with zero counts.

Each category contains categoryId, name, enabled, total, used, available
and state. Total and used include disabled categories. Available counts unused
prompts only for enabled categories of an ACTIVE client. States are EXHAUSTED
at zero, LOW for 1–100, and NORMAL above 100. The same rules apply to the
client summary. Category edits preserve the identifier and all draft references.
The display name must be 1–160 trimmed characters without control characters,
format characters or angle brackets. Enabled is a boolean.

Example PATCH body

```json
{"batchId":"64f100000000000000000001","name":"Dining experience","enabled":true}
```

Example reset body

```json
{"batchId":"64f100000000000000000001","epoch":0,"confirm":"RESET"}
```

Reset clears used flags in the entire current batch, including disabled
categories. It also releases prior consumption restrictions for future imports by this client. It preserves category settings and history. Filters do not restrict
a reset. Refresh the inventory after a 409 before requesting confirmation again.
Invalid input returns 400, authentication or CSRF failures 401 or 403, and
unknown or archived clients or missing category targets 404. A replaced batch
or repeated reset with an old epoch returns 409.

The public routes in CCRS-008 call these services using selection-specific authorization.

## CCRS-008 — Permanent QR page APIs

The frontend route `/r/:publicId` uses the immutable UUID v4 from the printed
QR. All paths below are relative to `/api/v1/public/clients/:publicId`.
These routes require no account or cookies. Responses use
`Cache-Control: private, no-store`. Use JSON for the POST body.

| Method and suffix | Input | Success |
| --- | --- | --- |
| GET (base path) | No query | 200 with businessName, logoUrl, googleReviewUrl and availability |
| GET /categories | Optional language | 200 with categories, an array of categoryId, name and available |
| GET /prompts | Required category, optional language and page | 200 with prompts and googleReviewUrl, plus hasMore when paged |
| POST /prompts/:promptId/use | JSON object with only usageToken | 204 with no body |

The profile's logoUrl is null or an API-relative public asset path.
Availability is AVAILABLE when at least one enabled category has an unused
prompt, otherwise DIRECT_ONLY. The Google link remains accessible in both
states. Expose it independently of prompt selection, usage or sentiment.

Categories include enabled entries from the active batch. The available
boolean reflects the optional language filter. No import yields an empty
list. For prompt selection pass the exact categoryId as the URL-encoded
category query value (1–256 trimmed characters without controls). Language
must be english, hindi or hinglish. Unknown, disabled or exhausted categories
and missing imports return an empty prompts array. Unknown query keys and
duplicate parameters are invalid.

Each prompt contains text, language, a random UUID v4 promptId and an opaque
usageToken. Without page, up to five distinct available prompts are sampled.
Pass page (1–2000) for five at a time ordered by draftId and a boolean
hasMore. Pages reflect current availability and may shift as prompts are used.
Selection is read-only. Submit the matching token within five minutes only
when the customer uses the selected prompt. The body has this shape:

```json
{"usageToken":"<opaque value from this selection>"}
```

Use the same publicId and issued promptId in the URL. Do not send a draft ID,
batch ID or client ID. The JSON limit is 10 KiB and the token limit is 8192
characters. A successful use records prompt usage only. No endpoint records
a published Google review.

| HTTP status | Meaning |
| --- | --- |
| 400 | Invalid UUID, query, path encoding or JSON body |
| 403 | INVALID_SELECTION for expired, tampered or mismatched authorization |
| 404 | CLIENT_NOT_FOUND for a missing or archived client |
| 409 | SELECTION_UNAVAILABLE after consumption, reset, replacement or disabling a category |
| 413 | JSON body too large |
| 429 | RATE_LIMITED for excessive requests |
| 503 | CLIENT_UNAVAILABLE for an inactive client. Reactivation restores the same URL. |

Errors use the standard error envelope. On 403 or 409 discard the selection
and request fresh prompts. Do not automatically retry usage. Per IP and
server process, limits are 60 public client requests per minute overall, 10 prompt
selections per minute and 15 usage submissions per minute.

## CCRS-009 — Super Admin notifications

The following endpoints require an authenticated Super Admin. Responses use
private, no-store caching. Both PATCH requests require the configured Origin,
`X-CSRF-Protection: 1` and either no body or an empty JSON object.

| Endpoint | Input | Success |
| --- | --- | --- |
| GET /api/v1/admin/notifications | Filters, page and limit | 200 with notifications and pagination |
| GET /api/v1/admin/notifications/summary | Filters only | 200 with total, active, resolved, unread and critical counts |
| PATCH /api/v1/admin/notifications/:id/read | Notification ObjectId, no query | 204, including retries |
| PATCH /api/v1/admin/notifications/read-all | Optional clientId, severity and status | 200 with markedRead, the number changed |

Filters are clientId (internal client ObjectId), severity (WARNING or CRITICAL),
status (ACTIVE or RESOLVED) and readStatus (READ or UNREAD). Without filters,
both GET endpoints include all history. For the active unread badge use
`/api/v1/admin/notifications/summary?status=ACTIVE` and read unread. Summary
counts apply to the same filtered set. The list sorts by createdAt then id,
both descending. Pagination returns page, limit, total and pages. Page defaults
to 1 and is capped at 100000. Limit defaults to 20 and is capped at 100.

Each notification contains id, clientId, type, severity, message, availableCount,
status, readAt, resolvedAt, createdAt and updatedAt. A null readAt means unread.
Reading does not resolve an alert. Read-all without filters marks every unread
notification including resolved history. Repeated reads retain the original
timestamp. Invalid inputs return 400, missing authentication 401, forbidden
requests 403 and an unknown notification ID 404.

GET /api/v1/admin/clients/:id adds inventoryState and inventoryWarning inside
client. The warning contains type, severity, message and availableCount only for
LOW or EXHAUSTED. Otherwise the warning is null.

| State | Condition | Type and severity |
| --- | --- | --- |
| NOT_IMPORTED | Active client without an active import | None |
| SUPPRESSED | Inactive or archived client | None |
| NORMAL | More than 100 available prompts | None |
| LOW | 1 through 100 available prompts | INVENTORY_LOW, WARNING |
| EXHAUSTED | Imported inventory with zero available prompts | INVENTORY_EXHAUSTED, CRITICAL |

Archived details require includeArchived=true. Public QR responses never
include these admin fields.

## CCRS-010 — Super Admin client history

All paths below start with `/api/v1/admin/clients/:id`. Use the 24-hex internal client ID. These GETs require a Super Admin session and return 200 with no-store caching.

- `GET /activity` returns `{activities, pagination}`. Each item has `id, action, actorType, actorId, requestId, createdAt, metadata`. Metadata may contain `fields, categoryRef, batchId, resetEventId`. The optional exact `action` filter accepts CLIENT_CREATED, PROFILE_UPDATED, CLIENT_ACTIVATED, CLIENT_DEACTIVATED, CLIENT_ARCHIVED, CLIENT_RESTORED, LOGO_UPLOADED, LOGO_REPLACED, LOGO_REMOVED, CATEGORY_UPDATED, CATEGORY_ENABLED, CATEGORY_DISABLED, INVENTORY_IMPORTED, INVENTORY_REPLACED or INVENTORY_RESET. Combined category edits use the availability action and list both field names.
- `GET /imports` returns `{imports, pagination}`. Each item has `batchId, outcome, recordCount, categoryCounts, createdAt, completedAt`. Each category count has `categoryId, count`. Filter by optional `outcome` of PENDING, SUCCEEDED, FAILED or CONFLICT.
- Both histories include archived clients. Optional `page` (1–100000, default 1), `limit` (1–100, default 20), `from` (inclusive) and `to` (exclusive) apply to both. Supply ISO datetimes with Z or offset, from before to. Sort by creation time then ObjectId descending. Pagination contains `page, limit, total, pages`.
- `GET /api/v1/admin/clients/:id` returns `{client}`. Optional `includeArchived=true|false` defaults to false. Existing details including logoUrl, publicUrl (permanent QR destination), inventoryState and inventoryWarning now include `inventory` (batchId, epoch, total, used, available, state, categories with categoryId, name, enabled and the same counts and state), `importSummary` (total, successful, latestAttemptAt and latestSuccessAt) and `latestActivity`. Missing dates and latest activity are null. Use inventoryState to distinguish NOT_IMPORTED and SUPPRESSED from exhaustion. Usage counts measure prompt use only.

Invalid IDs, unknown parameters and invalid filters return 400. Missing sessions return 401, forbidden access 403 and unknown clients or excluded archives 404. Archived profiles are read-only except for the two lifecycle operations below.

Tracked client mutations accept an optional UUID `Idempotency-Key`. Use a fresh key per operation and repeat it for retries. Keys are scoped to the client, with a separate global scope for creation. A duplicate reaching the log returns 409 DUPLICATE_OPERATION and rolls back. Existing preconditions may reject stale retries earlier. Without a key, independent HTTP requests are distinct.

## CCRS-011 — Super Admin dashboard

All three GET endpoints require an authenticated Super Admin. Successful responses use HTTP 200 and `Cache-Control: private, no-store`. Invalid or unknown query parameters return 400, missing authentication 401 and forbidden access 403. Both lists support positive integer `page` (default 1, maximum 100000) and `limit` (default 20, maximum 100). Empty lists return an empty array with total and pages both zero.

### GET /api/v1/admin/dashboard/summary

No query parameters. Example response

```json
{
  "clients": { "total": 5, "active": 4, "inactive": 1, "archived": 2 },
  "inventory": { "total": 250, "used": 60, "available": 150, "unavailable": 40 },
  "inventoryClients": { "normal": 1, "low": 1, "exhausted": 1, "notImported": 1 },
  "notifications": { "unread": 2, "critical": 1 },
  "enquiries": { "total": 6, "new": 2, "contacted": 1, "closed": 3 }
}
```

- Total clients includes active and inactive clients. Archived clients contribute only to the separate archived count.
- Inventory totals and usage include all categories in each non-archived client's current batch. Available counts include only unused prompts in enabled categories of active clients. For both summary inventory and each inventory alert, `total = used + available + unavailable`. Unavailable counts unused prompts blocked by an inactive client or disabled category, counting each prompt once even when both restrictions apply. Used prompts remain used regardless of availability. Missing inventory has zero in all four fields. Usage measures reusable feedback prompts and provides no evidence of a published Google review.
- Inventory classifications cover active clients only. NORMAL means more than 100 available, LOW means 1–100 and EXHAUSTED means zero after import. NOT_IMPORTED means no active batch.
- Notification counts include only ACTIVE notifications. Unread requires a null readAt. Critical includes read and unread CRITICAL notifications. The two counts can overlap. An empty dashboard returns zero for all counters.

### GET /api/v1/admin/dashboard/activity

Optional `action` uses the exact CCRS-010 activity enum. Returns newest first by createdAt then activity ObjectId descending. Includes archived clients with their current identity. A missing client reference yields a null client. Metadata includes only field names.

```json
{
  "activities": [{
    "id": "67aa00000000000000000001",
    "client": { "id": "67aa00000000000000000002", "clientId": "CL-1234567890ABCDEF", "businessName": "Example", "status": "ACTIVE" },
    "action": "PROFILE_UPDATED", "createdAt": "2026-12-28T09:00:00.000Z",
    "metadata": { "fields": ["businessName"] }
  }],
  "pagination": { "page": 1, "limit": 20, "total": 1, "pages": 1 }
}
```

### GET /api/v1/admin/dashboard/inventory-alerts

Only page and limit are accepted. Active clients appear in EXHAUSTED, LOW, NOT_IMPORTED order, then by available count and human-readable clientId ascending. Severity is CRITICAL, WARNING or null respectively. notificationId references a matching active inventory notification when present. Missing imports have no notification. Counts come from current inventory even if notification reconciliation is pending.

```json
{
  "alerts": [{
    "id": "67aa00000000000000000002", "clientId": "CL-1234567890ABCDEF",
    "businessName": "Example", "status": "ACTIVE", "total": 120, "used": 90, "available": 30, "unavailable": 0,
    "inventoryState": "LOW", "severity": "WARNING", "notificationId": "67aa00000000000000000003"
  }],
  "pagination": { "page": 1, "limit": 20, "total": 1, "pages": 1 }
}
```

## CCRS-012 — Enquiries

### POST /api/v1/public/enquiries

Accepts only the four required JSON strings below. No query parameters, credentials or admin fields are required or accepted as submission data. The uncompressed JSON body limit is 16 KiB.

```json
{
  "name": "Example Person",
  "email": "person@example.org",
  "contactNumber": "+44 (20) 7946-0123",
  "description": "Please explain how to get started."
}
```

- Name is 1–120 characters with whitespace collapsed. Email is trimmed, lowercased and validated up to 254 characters.
- Contact number accepts up to 32 characters including spaces, periods, hyphens and parenthesized digit groups. Storage keeps 7–15 digits and an optional leading plus. International numbers must start with a nonzero country code digit.
- Description is 1–2000 characters after trimming. Name, description and notes are plain text without angle brackets. Description and notes support line breaks.
- Success returns HTTP 201 with `{"received":true}`. Matching normalized submissions in one fixed ten-minute window receive the same acknowledgement and create one record. No public read routes exist.
- Invalid input returns 400, oversized requests 413, unsupported compression 415 and more than five attempts per IP per 15 minutes 429.

### Super Admin management

Use the authenticated Super Admin session. PATCH requires the configured Origin and `X-CSRF-Protection: 1`. All successful reads and updates return 200 with private, no-store caching. The ID is a 24-hex MongoDB ObjectId. Unknown query and body fields are rejected.

| Method and path | Contract |
| --- | --- |
| GET /api/v1/admin/enquiries | Optional page (1–100000, default 1), limit (1–100, default 20), status (NEW, CONTACTED, CLOSED), search (1–100 characters). Case-insensitive literal substring search across name, email and stored contact number. Returns `{enquiries, pagination}` ordered by createdAt and then _id descending. |
| GET /api/v1/admin/enquiries/summary | Returns `{"total":6,"new":2,"contacted":1,"closed":3}` across all enquiries. Empty counts are zero. |
| GET /api/v1/admin/enquiries/:id | Returns `{enquiry}` with full admin details. |
| PATCH /api/v1/admin/enquiries/:id/status | Accepts only `{"status":"CONTACTED"}` or another valid status. Returns `{enquiry}` with full details. |
| PATCH /api/v1/admin/enquiries/:id/notes | Accepts only `{"adminNotes":"Follow up next week"}`, up to 4000 trimmed characters. Empty string clears notes. Returns `{enquiry}` with full details. |

List items include id, name, email, contactNumber, status, contactedAt, closedAt, createdAt and updatedAt. Full details add description and adminNotes. Pagination includes page, limit, total and pages. Only the list accepts query parameters.

NEW can advance to CONTACTED or CLOSED. CONTACTED can advance to CLOSED. Repeating the current status preserves timestamps. Direct closure leaves contactedAt null. Invalid input returns 400, unauthenticated access 401, forbidden requests 403, unknown records 404 and backward transitions 409.

GET /api/v1/admin/dashboard/summary includes the same counts under `enquiries` in the existing dashboard snapshot. Enquiries are independent of client and inventory counts.

## CCRS-FIX-011 — Archived client lifecycle

Both routes under `/api/v1/admin/clients/:id` require a Super Admin session, allowed origin and existing CSRF header. The path ID is the MongoDB ObjectId. Only ARCHIVED clients with a non-null deletedAt qualify. Missing clients return 404, other states return 409, malformed requests return 400, unauthenticated requests return 401 and forbidden requests return 403.

- `POST /restore` clears deletedAt and records CLIENT_RESTORED. Returns the standard client DTO with the original identifiers and QR URL. Public access remains unavailable (503) until an explicit status PATCH to ACTIVE.
- `DELETE /permanent` requires exactly one string field named clientId matching the displayed client ID, including case and whitespace. A mismatch returns 400 CONFIRMATION_MISMATCH. Successful deletion removes all associated records and attempts logo cleanup after commit. No restore is possible afterward. On an uncertain response, refresh details before deciding whether to retry.

## CCRS-DEPLOY-001 Vercel operations

All 41 versioned routes remain unchanged. On Vercel the existing per-IP limits apply across instances through Atlas. The additional infrastructure-only GET /api/internal/reconcile requires the Vercel Cron bearer secret. It returns 204 for a completed or already leased pass, 401 for invalid authorization and 503 for unavailable initialization or job failure. It has no browser caller.
