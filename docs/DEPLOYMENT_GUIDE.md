# CCRS development database

Run backend commands from `backend/`. Keep secrets in a protected environment.
Set NODE_ENV=development and use a transaction-capable replica set or Atlas
cluster. The database path in MONGODB_URI must be /ccrs_development before
any query options. A local example is `mongodb://127.0.0.1:27017/ccrs_development`
with a local replica set. Preserve credentials and connection options when
changing the database path. Check shell overrides before launching.

1. Stop the development watcher and server before changing the database.
2. Verify the effective database is ccrs_development and inspect its inventory
   before any initialization. Never copy legacy records or sessions.
3. Run `npm run typecheck`, `npm run build` and `npm test`.
4. For initial setup, provide the existing seed settings securely and run
   `npm run seed:admin`. The seed only inserts a missing singleton.
5. Run `npm start` or `npm run dev`. Startup creates the required indexes.
   Verify both health routes and the [index inventory](DATABASE_SCHEMA.md#ccrs-fix-003--database-boundary).

## Optional Atlas account hardening

An Atlas project administrator can open Database Access, add a database user,
grant readWrite only on ccrs_development and restrict access to the development
cluster. Store the new credential in the approved secret store. Schedule a
separate authorized switch and verify startup, seeding permissions, transaction
support and denied access to unrelated databases. Leave the legacy account
and its permissions untouched. See [Atlas database users](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/).
