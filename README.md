# Center Client Review System

The Express backend supports one Super Admin and permanent public QR links. Prompts help customers describe genuine experiences. Usage does not establish that a review was published.

## Start a development backend

Use Node.js 24 and npm 11 (audit environment), plus an initialized, writable MongoDB replica set with transaction support. A standalone MongoDB server cannot run the transactional workflows. Work from the repository root initially.

```sh
cd backend
npm ci
test -e .env || cp .env.example .env
```

Configure the following in the private backend environment. Preserve existing values and check for shell overrides. The local URI assumes an existing replica set named rs0.

- Set `NODE_ENV=development`, `PORT=5000` and `MONGODB_URI=mongodb://127.0.0.1:27017/ccrs_development?replicaSet=rs0` for that local setup. Verify the database before seeding.
- Set `CORS_ORIGIN=http://localhost:5173` and `PUBLIC_FRONTEND_URL=http://localhost:5173` for a local browser app on that origin. Use localhost consistently in browser URLs.
- Generate 32 random bytes in a secret manager, encode as hex and supply as `JWT_SECRET`. Never commit secrets.

Run the checks below. Tests use mocks for database operations and need temporary loopback ports. They do not require a running API.

```sh
npm run typecheck
npm test
npm run build
```

For first setup only, inject `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` in a private shell (at least 15 characters, at most 72 UTF-8 bytes). Run `npm run seed:admin`, then remove both seed variables. Repeating this command preserves the existing account.

Run `npm run dev` for source watching or `npm start` after building. From a second shell, verify both probes on the configured port.

```sh
curl -fsS http://localhost:5000/api/v1/health
curl -fsS http://localhost:5000/api/v1/health/ready
```

Expect HTTP 200 with status `ok` and `ready` respectively. For readiness failures check the configured database, connectivity and server logs without sharing secrets. For a frontend build run `npm run build` in `frontend/`.

## References

- [Frontend integration](docs/FRONTEND_INTEGRATION_GUIDE.md) · [API contract](docs/API_CONTRACT.md) · [JSON imports](docs/JSON_IMPORT_FORMAT.md)
- [Deployment](docs/DEPLOYMENT_GUIDE.md) · [Security rules](docs/SECURITY_RULES.md) · [Database schema](docs/DATABASE_SCHEMA.md)
- [Backend audit](docs/FINAL_BACKEND_AUDIT.md) · [Project status](docs/PROJECT_STATUS.md) · [Deferred performance verification](docs/LOAD_TEST_REPORT.md)
