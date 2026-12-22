## CCRS-003 — Super Admin

Run commands from the npm package directory. Configure backend/.env relative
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
