# Frontend architecture

## Local setup

Use Node.js 24 and npm 11. From frontend/ run npm ci. Copy .env.example to .env.local only if no local configuration exists. Set VITE_API_BASE_URL to `http://localhost:5000/api/v1` for the local backend. Restart Vite after changes. npm run dev binds localhost on port 5173 and fails if occupied. Configure the backend admin origin as `http://localhost:5173` for this setup.

Zod checks the browser configuration at startup. Supply a canonical HTTP(S) origin followed by /api/v1 without credentials, query, fragment or trailing slash. Provide the production HTTPS value before building. Vite embeds public variables in the bundle. Never put secrets in VITE_ variables. Real environment files are ignored.

## Composition and ownership

- src/main.tsx mounts StrictMode, the root error boundary and BrowserRouter. The host must serve index.html for browser deep links while preserving API paths.
- src/app/App.tsx owns the route table, TanStack Query client and React Hot Toast outlet. Automatic query retries are off. Keep server state in Query. Use local React state for local interactions. Add Zustand only when shared client state is necessary.
- src/pages contains the temporary page and Not Found view. src/components holds reusable UI including the error boundary. src/styles/global.css imports Tailwind CSS v4 through the Vite plugin.
- src/config validates the environment. src/api owns HTTP transport. Add hooks, assets, shared types and utilities only when code needs them.

## Browser routes

| Group | Paths |
| --- | --- |
| General | /, /about, /services |
| Admin | /admin/login, /admin/dashboard, /admin/clients, /admin/clients/new, /admin/clients/:id, /admin/alerts, /admin/enquiries |
| Permanent QR | /r/:publicId |
| Other paths | Not Found with a home link |

The admin route loads AdminGate on demand. The gate checks the session before rendering protected content, including unknown admin paths. The dashboard, client list, creation, profile, notifications and enquiry screens each load on demand. Inventory, QR and history stay in the profile. The shared website defers the enquiry form until opened. Public QR visits load the feedback route without starting a session query. Only explicit prompt use sends the matching usage token. Writing and copying text remain local.

Keep the Suspense fallback outside the protected layout during initialization. Run the production build to inspect emitted chunk sizes. The entry size excludes route chunks, CSS and assets. A smaller entry alone does not measure end-user latency.

## Authenticated admin layout

AdminGate supplies the verified profile to src/layouts/AdminLayout.tsx. The layout owns the main landmark and renders nested pages through Outlet. Child pages supply their own heading without another main wrapper. The admin index leads to Dashboard. Login, general pages and public QR routes stay outside the layout.

The desktop sidebar uses w-sidebar (248px) and collapses to a 68px icon rail with accessible link names. The active link follows the URL. Client details select All Clients and creation selects Add Client. The 64px header includes a breadcrumb, navigation toggle, profile, sign-out action and the active unread notification count linking to Alerts. NotificationBell owns the only 60-second poll, mounted inside the authenticated layout. It pauses in the background and shares active summary data with the Alerts screen. The first unread snapshot establishes a baseline. Later snapshots distinguish new and escalated notifications by ID and alert type. On small screens the breadcrumb moves below the header. Content uses 16px padding below sm and 24px otherwise.

Below lg the navigation opens in a native modal drawer with a close button and Escape handling. Selecting a destination closes the drawer and focuses main content. A skip link bypasses navigation. The layout reuses session logout and offers retry on failure.

## Super Admin session

- src/features/auth/Login.tsx uses React Hook Form and Zod. Credentials go directly to the login request and stay out of the Query cache, browser storage and application logs.
- src/features/auth/AdminGate.tsx checks the session before rendering a protected outlet. The loading state hides private content. Temporary errors offer manual retry. Confirmed signed-out visitors see login. A validated history-state destination restores known admin paths with their query and hash. Other destinations fall back to /admin/dashboard.
- src/features/auth/session.ts coordinates login, profile restoration, refresh and logout. The shared Query client in src/app/queryClient.ts stores the validated admin profile in memory. Sign-out and confirmed invalidation clear non-session queries and mutation records. A failed logout offers retry without reporting a successful sign-out.
- Concurrent checks share a promise per tab. Same-origin Web Locks serialize session operations and limit the wait to acquire a lock to 30 seconds. Each holder checks /auth/me before rotating. Without Web Locks, an expired access cookie requires a new sign-in. BroadcastChannel signals login and logout without personal data. Keep admin tabs on one canonical origin. The API remains the authorization boundary.

## Transport

Use the Axios instance from src/api/client.ts with a leading slash relative to the configured base, for example `api.get('/health')`. Absolute URLs and API-root escapes are rejected. Its Fetch adapter includes credentials on /admin/ and /auth/ requests and omits them on public requests. Protected POST, PUT, PATCH and DELETE requests add X-CSRF-Protection with value 1. Let the browser set Origin and multipart boundaries.

Timeout is 15 seconds. Rejections contain code and message with status and requestId when supplied. Network, timeout and malformed responses have generic fallbacks. No request logging or browser token storage is implemented. Only an admin 401 starts interceptor recovery. Only a rejected admin GET can replay once. Mutations return the original rejection after successful recovery. Auth endpoints and public requests never trigger the interceptor recovery loop. See the [API contract](API_CONTRACT.md) and [browser flows](FRONTEND_INTEGRATION_GUIDE.md).

## Checks

Run npm run typecheck, npm run build, npm run lint and npm test in frontend/. Vitest uses jsdom for rendering and React Testing Library with MemoryRouter for route coverage. Transport tests use Node Fetch stubs to inspect constructed requests without a live service. Tests use a fixed local example base URL.
