## CCRS-003 — Super Admin

Run commands from the npm package directory. Configure .env relative
to that directory or inject environment variables. Keep secrets out of source control.

- Set MONGODB_URI, CORS_ORIGIN and JWT_SECRET. Generate the signing secret from
  at least 32 random bytes and encode it as hex. Changing it invalidates both cookies.
  Set NODE_ENV=production behind HTTPS. Use a same-site frontend and API.
- Inject SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD only for npm run seed:admin.
  Use a unique password of at least 15 characters and at most 72 UTF-8 bytes.
  Repeat runs preserve the existing account and credentials.
- HS256 access tokens last up to ten minutes. Refresh tokens rotate within a
  fixed seven-day session. Each token has a distinct audience. Cookies use
  HttpOnly, SameSite=Strict and Path=/ with Secure and __Host- in production.
- Apply origin and custom header checks to every cookie-based mutation.
  See [OWASP CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html#employing-custom-request-headers-for-ajaxapi).
- Login allows ten attempts per IP per fifteen minutes per process. Use a shared
  limiter at the edge for multiple instances. Behind a proxy, configure trusted
  hops for the actual deployment before relying on client IP separation.
- Never log request bodies, cookies, signing secrets or credential hashes.

## CCRS-005 — Logo files and permanent QR origin

Set PUBLIC_FRONTEND_URL before starting the server. Use a stable HTTP(S)
origin without credentials, path, query, fragment or trailing slash. Production
requires HTTPS. Keep the origin stable for the lifetime of printed QR codes.
A domain migration needs continued routing from the old origin.

Admin authentication and CSRF checks precede multipart parsing. Validate file
names, MIME, PNG structure, CRCs, image dimensions and bounded decompression.
Decode and re-encode pixels to discard metadata. The PNG codec comes from
the installed qrcode dependency. Verify compatibility when upgrading it.

Keep backend/uploads/logos private to the server and persistent across restarts.
Do not mount uploads as a public static directory. The storage provider uses
exclusive UUID keys. Serve only linked assets for non-archived clients through
the public handler. Remove old or failed files only after checking database
references. Investigate cleanup warnings and verify a key is unreferenced
before retrying removal. Use shared storage for multiple server instances.

## CCRS-006 — Import safeguards

Authenticate the Super Admin and enforce Origin and CSRF before accepting files.
Resolve the client from the route and exclude archived clients. Never accept
database selectors, update operators or tenant identifiers from an upload.
The file guard accepts one application/json .json file up to 10 MiB. Reject
malformed UTF-8, excessive nesting, operator keys and prototype keys.

Preview must be read-only. Bind confirmation to the exact bytes, tenant and
previous batch. Require an explicit REPLACE action and revalidate at replacement.
Only reusable assistance for genuine customer feedback belongs in inventory.
Do not recycle customer-specific reviews or imply that copying proves publication.

Treat the preview digest as a file and version check. Authentication and CSRF
protection remain mandatory. Review content before confirming replacement.
Schema validation cannot establish that a statement describes a real experience.
Use a MongoDB replica set or sharded cluster with transaction support.

## CCRS-FIX-003 — Database isolation

The server and seed command disable Mongoose automatic collection and index
creation while connecting. They validate the effective database before
explicit initialization. Development requires ccrs_development. All environments
reject hotel_review_management. Never change NODE_ENV to bypass this guard.

Database selection is an application safeguard. Restrict Atlas access separately
to the intended database and cluster. The existing account was retained during
isolation and still has broader permissions. See [deployment](DEPLOYMENT_GUIDE.md).

## CCRS-007 — Reusable prompt inventory

Protect category edits and resets with Super Admin authorization, Origin
validation and CSRF protection. Confirm reset explicitly against the batch
and epoch currently displayed. Scope all inventory reads and writes to the
resolved client and active batch. Never take the client from a request body.

Selection is read-only and returns up to five unused prompts from an enabled
category of an active client. Only the internal usage service may transition
an unused prompt to used. Reject stale selections after replacement or reset.
Commit usage and its history together. Usage only tracks prompt availability.
Neither selection, copying nor usage proves a review was published. Reset is
for reusable feedback assistance only. Never import or recycle customer-specific
review text.

## CCRS-008 — Public QR pages

Resolve only immutable public UUIDs. Return explicit business, category and
prompt fields. Never expose raw draft IDs, internal client or batch IDs,
usage history, admin details, owner data or numeric inventory counts.
Disable caching on mutable public responses, including errors. Public routes
ignore admin cookies. Allow browser reads from the configured frontend and
CORS origins. Do not send credentials with these requests.

Each prompt gets a random handle and a five-minute AES-256-GCM authorization
using a purpose-specific HKDF key derived from JWT_SECRET. Authenticate both
route UUIDs as associated data. The encrypted selection carries the draft,
category, batch, epoch and expiry. Keep usage tokens in memory, send them only
in the POST body and exclude them from logs, URLs and analytics. Changing
the signing secret invalidates outstanding selections.

Verify authorization before calling the existing transactional usage service.
It checks active client and category state, batch and reset epoch and changes
only an unused draft. Concurrent submissions and overlapping selections can
produce only one usage event per draft and epoch. Do not infer publication
from opening Google, copying text or recording prompt usage. Offer the direct
Google link for every active business without requiring positive feedback.

The in-process IP limits are 60 public QR API requests, 10 selections and 15 usage
submissions per minute. Configure a shared edge limiter for multiple instances
and validate trusted proxy settings before relying on forwarded IPs.

## CCRS-009 — Notification access

Notification history, counts and inventory warnings are Super Admin data.
Never add them to public client, category, selection or usage responses.
Validate notification IDs and client filters as ObjectIds. Do not accept
client-supplied message text, counts, read timestamps or resolution state.
Apply Origin and CSRF checks to both read mutations. Only server-side inventory
changes or reconciliation may generate or resolve alerts. Retain past rows
and avoid exposing database exceptions in reconciliation logs.

## CCRS-010 — Client history

Restrict profile and history reads to Super Admin. Scope each query to the validated route client. Archived read access grants no mutation or public access. Keep Origin and CSRF checks on mutations. Never persist request bodies, changed values, uploaded data, cookies, tokens or credentials in activity. Return allowlisted fields only and exclude retry hashes. Keep activity append-only through the application and restrict database write privileges accordingly. Prompt usage does not prove a published Google review.

## CCRS-012 — Enquiry privacy

Public submission accepts only strict JSON input under a dedicated body and per-IP attempt limit. The limiter is process-local. Public retries within a fixed ten-minute bucket return the same generic success response. Matching submissions on opposite sides of a bucket boundary can create separate enquiries.

Keep contact details, descriptions, private notes and search strings out of logs, including proxy query logs. Never expose submission keys in DTOs. The public endpoint offers no read or management capabilities. Only the Super Admin may access stored enquiries. Admin updates require Origin and CSRF checks. Use literal escaped search, explicit update fields, conditional status writes and no-store responses. Dashboard integration exposes aggregate counts only.

## CCRS-013A — Production safeguards

The shared server and seed connection guard also rejects ccrs_development, ccrs_loadtest, test, admin, config and local in production, case-insensitively. Confirm the intended database name and deployment-specific grants independently. Keep the database identity scoped to CCRS and restrict activity records to append and read operations. Use authenticated TLS and a transaction-capable database.

Keep no-store on admin and authentication responses including early failures. Verify proxy cache behavior, same-site HTTPS cookies and effective client IPs before release. Keep process-local limiter limitations, durable logo storage, log redaction and database role evidence on the release checklist in [SECURITY_AUDIT.md](SECURITY_AUDIT.md).
