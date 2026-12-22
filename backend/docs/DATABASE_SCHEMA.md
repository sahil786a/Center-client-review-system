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

Single-client reads and mutations use _id and require null deletedAt.
Mutations also exclude ARCHIVED in the atomic update predicate. Deletion
sets status to ARCHIVED and deletedAt to the current time in one write.
