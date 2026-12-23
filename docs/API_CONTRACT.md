## CCRS-003 — Super Admin authentication

All POST requests require the configured Origin and `X-CSRF-Protection: 1`.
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
`X-CSRF-Protection: 1`. Use JSON for request bodies. The path parameter
`:id` is the 24-character MongoDB ObjectId returned as `id`.

| Method and relative path | Input | Response |
| --- | --- | --- |
| POST / | ownerName, businessName, googleReviewUrl | 201 with client |
| GET / | Optional page, limit, search, status | 200 with clients and pagination |
| GET /:id | None | 200 with client |
| PATCH /:id | At least one creation field | 200 with client |
| PATCH /:id/status | status of ACTIVE or INACTIVE | 200 with client |
| DELETE /:id | None | 204 after archiving |

Owner and business names are trimmed with limits of 120 and 160 characters.
Supported HTTPS review links are `g.page/r/<code>/review` and
`search.google.com/local/writereview?placeid=<place-id>`. Validation checks
link format only. Unknown body and query fields are rejected.

A client contains id, clientId, publicId, ownerName, businessName, slug,
googleReviewUrl, logoUrl, status, createdAt, updatedAt and deletedAt.
New clients are ACTIVE with null logoUrl and deletedAt. Renaming regenerates
the slug and preserves both generated identifiers.

Lists use newest-first ordering with an id tie-breaker. Page defaults to 1
(maximum 100000), limit to 20 (maximum 100). Pagination includes page, limit,
total and pages. Search matches literal case-insensitive substrings in ownerName,
businessName or clientId (up to 100 characters). Archived clients appear only
with status=ARCHIVED. ACTIVE and INACTIVE filters are also supported.

Invalid inputs return 400. Missing or archived targets return 404 for details
and mutations. Exhausted identifier retries return 409. Authentication and
authorization failures return 401 and 403 respectively.
