// Driver errors can include a connection string or a duplicate record value.
// Keep known-safe messages and stack locations, never the raw error or cause.
export function startupError(value: unknown) {
  const error = value instanceof Error ? value : new Error();
  const name = /^(?:Error|TypeError|RangeError|Mongo(?:ose)?[A-Za-z]*Error)$/.test(error.name)
    ? error.name : "Error";
  const rawCode = "code" in error ? error.code : undefined;
  const code = typeof rawCode === "number" || (typeof rawCode === "string" &&
    /^(EADDRINUSE|EACCES|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|ECONNRESET)$/.test(rawCode))
    ? rawCode : undefined;
  const message = /^listen EADDRINUSE: address already in use [0-9.:]+$/.test(error.message)
    || error.message === "Database isolation check failed"
    ? error.message : "Startup error details withheld";
  const stack = (error.stack ?? "").split("\n").slice(1).flatMap(line => {
    if (!line.startsWith("    at ")) return [];
    const location = line.match(/(?:node:[\w/-]+|[\w.-]+\.[cm]?[jt]s):\d+:\d+\)?$/);
    return location ? [location[0].replace(/\)$/, "")] : [];
  });
  return { name, code, message, stack };
}
