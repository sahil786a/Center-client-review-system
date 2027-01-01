## CCRS-003 — Authentication

- admins stores the fixed string _id super-admin, unique normalized email,
  bcrypt passwordHash and SUPER_ADMIN role.
- sessions uses a random UUID _id, indexed adminId, SHA-256 refreshHash and
  expiresAt with a zero-second TTL index. Both models use timestamps and exclude
  hashes from default projections.
- Startup and seeding create indexes. The MongoDB account needs index creation
  privileges. Access checks enforce expiry independently of TTL cleanup.
  Rotation conditionally replaces the current hash. Logout and replay delete the row.

## CCRS-004 — Clients

The shared `clients` collection uses an ObjectId _id. Each record has an
immutable CL- identifier (16 random hexadecimal digits) and an immutable
publicId (UUID v4). Separate unique indexes reserve both values even after
archiving. Creation retries duplicate keys up to three total attempts.

Records store ownerName, businessName, a derived nonunique slug, googleReviewUrl,
nullable logoUrl, status, createdAt, updatedAt and nullable deletedAt.
The server creates compound indexes on (deletedAt ascending, createdAt descending,
_id descending) and (status ascending, createdAt descending, _id descending).
Literal substring search can scan the filtered records.

Ordinary single-client reads and mutations use _id and require null deletedAt.
Mutations also exclude ARCHIVED in the atomic update predicate. Deletion
sets status to ARCHIVED and deletedAt to the current time in one write.

## CCRS-005 — Logo references and permanent URLs

The existing nullable clients.logoUrl stores the public asset path. A partial
ascending index covers string logoUrl values for asset lookups and cleanup.
Logo writes match the client ID, previous URL and non-archived state atomically.
Archiving retains the reference and prevents public access. The server derives
publicUrl from the configured origin and immutable publicId on each response.
QR images are generated on demand and require no collection or stored files.

## CCRS-006 — Import storage

All three shared collections have timestamps and a mandatory clientId referencing
the client's internal ObjectId. This reference differs from the human-readable
client code. The client has a nullable activeImportBatchId. Scope inventory reads
by both clientId and the active batchId.

- categories holds categoryId and name, unique by clientId, batchId and categoryId.
- review_drafts holds draftId, language, category, text, keywords, isUsed and
  a server-generated contentHash. Separate unique indexes on draftId and
  contentHash within each client and batch permit ID reuse across batches.
  A compound index supports category lookups within the same scope.
- import_batches stores recordCount, categoryCounts, outcome and completedAt.
  A clientId, descending createdAt and descending _id index supports history.

Replacement requires transaction-capable MongoDB. A PENDING history row is
created before the transaction. The transaction checks the previous batch and
archive state, changes the pointer, writes the new inventory, deletes only the
previous inventory for that tenant and marks the new batch SUCCEEDED. Aborts
leave prior inventory intact. A conditional update records FAILED or CONFLICT.
A process crash or loss of database connectivity can leave a PENDING batch.

## CCRS-FIX-003 — Database boundary

Development uses only `ccrs_development`. The shared legacy database
`hotel_review_management` is prohibited for both startup and seeding.
The two databases use different draft schemas and uniqueness rules.
Never synchronize CCRS indexes against the legacy collections.

The verified index counts include each collection's built-in _id index.

| Collection | Count | Additional index keys |
| --- | --- | --- |
| admins | 2 | unique email |
| sessions | 3 | adminId, expiresAt TTL |
| clients | 6 | unique clientId, unique publicId, deletedAt/createdAt/_id, status/createdAt/_id, partial logoUrl |
| client_deletions | 1 | original client ObjectId as _id |
| categories | 2 | unique clientId/batchId/categoryId |
| review_drafts | 4 | unique clientId/batchId/draftId, unique clientId/batchId/contentHash, clientId/batchId/category |
| import_batches | 2 | clientId/createdAt/_id |

## CCRS-007 — Active inventory and prompt history

The category name is editable. The immutable reference used by drafts remains
categoryId. Categories default to enabled, including previously imported rows
without this field. New batches get their own categories and settings.

Clients have an inventoryEpoch counter, initially zero. Reset increments it.
A client write in each mutation serializes changes with import activation,
archive and status updates. The transaction checks the pre-write batch pointer
and, for usage and reset, the epoch. Errors abort the transaction. Snapshot
reads keep category counts and sampling consistent with the active batch.

Two additional review_drafts indexes cover category and language filtering
with clientId and batchId first, followed by category/isUsed/language or
language/category/isUsed. Existing indexes are retained.

The append-only prompt_events collection stores clientId, batchId, epoch,
action and timestamps. USED events reference draftId and category. RESET
events record clearedDraftIds, including flags supplied by the import.
No prompt text is copied into history. A partial unique index on clientId,
batchId, epoch and draftId applies to USED events. A clientId, batchId and
descending createdAt index supports history queries. Import replacement
does not remove prompt events. Including the new _id index, the expected
inventory is now 24 indexes across seven collections after server startup.

## CCRS-009 — Persistent inventory notifications

The notifications collection stores clientId (required immutable Client
ObjectId), type, severity, message, availableCount, status, nullable readAt
and resolvedAt, and timestamps. The partial unique clientId index applies
to ACTIVE rows. Resolved rows retain the last warning snapshot and the
resolution time. A later warning creates a new row. Indexes support descending
createdAt and _id pagination globally and by clientId, plus status/readAt/severity
filtering. The clients status/_id index is restricted to active clients with
an ObjectId activeImportBatchId for reconciliation.

Inventory mutations and their notification writes share a transaction and the
client write lock. Availability counts unused drafts in enabled categories of
the active batch only. Changes within an alert update its count and severity.
Escalation to CRITICAL clears readAt. Recovery above 100, deactivation or
archival resolves the active row. Reactivation evaluates the current batch.

At startup and once per minute, a non-overlapping worker reads up to 25 eligible
clients and 25 active alert references using indexed cursors. It deduplicates
the page by client and checks each in a snapshot transaction. Only a discrepancy
requires a client version increment and alert write. Cursors wrap independently.
This background check is incremental, so larger installations may need several
passes to cover every client. Shutdown stops scheduling and drains in-flight work.

## CCRS-010 — activity_logs

Append-only Super Admin activity uses a required clientId (Client ObjectId), action enum, actorType SUPER_ADMIN, actorId (Admin string ID), server requestId, createdAt, private retryKey and strict metadata. Metadata stores only edited field names and optional ObjectId references to a category row, batch or reset event. Category references can outlive replaced rows. No prior activity is inferred or backfilled.

Startup creates indexes on (clientId, createdAt descending, _id descending), (clientId, action, createdAt descending, _id descending) and unique retryKey. The key hashes the operation scope and UUID, defaulting to the server request ID. Activity commits with the associated mutation. Archive and replacement retain history. Existing import_batches supply attempts and outcomes, prompt_events retain usage and resets, and notifications retain alert history. Profile reads share one snapshot.

## CCRS-011 — Dashboard indexes

Added two non-unique activity_logs indexes for global newest-first pagination, `{createdAt: -1, _id: -1}` and `{action: 1, createdAt: -1, _id: -1}`. Client-specific history indexes remain in place. The dashboard uses existing clientId and batchId index prefixes for categories and review_drafts. It creates no dashboard collection or additional event records.

## CCRS-012 — enquiries

Centralized enquiries have no client reference. Required strings are name, email, contactNumber and description. Status defaults to NEW and advances to CONTACTED or CLOSED via atomic conditional updates. adminNotes defaults to an empty string. contactedAt and closedAt default to null and use database time on the corresponding transition. Mongoose maintains createdAt and updatedAt.

The private immutable submissionKey is an HMAC-SHA256 digest of the normalized submission and fixed ten-minute time bucket. The unique index enforces deduplication across concurrent inserts. Records do not expire when the bucket changes.

- `{createdAt: -1, _id: -1}` supports chronological pagination.
- `{status: 1, createdAt: -1, _id: -1}` supports status-filtered pagination and summary aggregation.
- `{submissionKey: 1}` is unique.

Startup creates these indexes after the database isolation check. No automatic conversion into client records occurs.

## CCRS-FIX-011 — Terminal deletion and restoration

The first transactional write matches an archived client with a deletion timestamp. Restore clears the timestamp, switches to INACTIVE, reconciles alerts and records CLIENT_RESTORED. Permanent deletion also matches the exact human clientId. Concurrent operations contend on the profile, so a retry checks the state again. Pending import creation takes a transactional write on the non-archived client to prevent late orphan batches.

Permanent deletion removes the profile and all categories, review_drafts, import_batches, prompt_events, notifications and activity_logs scoped to its ObjectId, including historical batches. This is the only exception to append-only event and activity retention. The same transaction inserts a client_deletions document containing only the original ObjectId as _id, actorId and deletedAt. No business data, request content or asset URL is retained in that collection.

After majority commit, the logo remover validates the storage key and checks that no client still references the URL. Failures log “Logo cleanup failed” with the key. There is no automatic retry. For a logged key, verify the UUID PNG filename and check the full logo URL against all clients, including archives, before retrying through the storage provider. Treat an absent file as already removed. If the process stops between commit and cleanup, reconcile unreferenced files during a maintenance window with uploads stopped. Never repeat the database deletion to retry asset cleanup.

### CCRS-FINAL-001 consumption across replacements

When retiring a batch, replacement stores its consumed normalized content hashes in an optional private retiredUsedHashes array on that client's import_batches document. The transaction reads current usage and matches older hashes for incoming text using the clientId index prefix. Reset unsets these arrays only for the confirmed client and preserves the event log. Permanent deletion already removes owned batches. No backfill is possible from deleted text alone. Review pre-release inventory against trusted usage records before reimport. Monitor transaction cost for clients with long import histories.

## CCRS-DEPLOY-001 Vercel infrastructure

The approved existing Atlas database also holds GridFS ccrs_logos.files (unique filename) and ccrs_logos.chunks (unique files_id and n), ccrs_rate_limits (keyed IP digest per scope, TTL expiresAt) and ccrs_jobs (inventory lease and two scan cursors). Standalone local storage is unchanged. File writes and client pointer transactions remain separate. Back up files and chunks together with client references. Investigate orphaned uploads after timeouts before approving any cleanup.
