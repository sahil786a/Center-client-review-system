import { z } from "zod";
import { ApiError } from "../../shared/errors/api-error.js";
import { statuses } from "./model.js";

const text = (max: number) => z.string().trim().min(1).max(max)
  .regex(/^[^\p{Cc}\p{Cf}<>]+$/u).transform(value => value.normalize("NFC").replace(/\s+/gu, " "));

const googleHosts = new Set([
  "g.page", "google.com", "www.google.com", "google.co.in", "www.google.co.in",
  "search.google.com", "maps.google.com", "maps.app.goo.gl", "goo.gl",
  "share.google", "business.google.com",
]);

function reviewLink(value: string) {
  if (value.length > 2048 || !/^https:\/\/[a-z.]+(?::443)?(?:[/?#]|$)/i.test(value) ||
    /[\s\\\p{Cc}]|%(?![a-f\d]{2})/iu.test(value)) return false;
  const url = URL.parse(value);
  if (!url || url.protocol !== "https:" || url.username || url.password ||
    url.port || !googleHosts.has(url.hostname)) return false;
  if (url.hostname === "goo.gl" && !/^\/maps\/[^/]/.test(url.pathname)) return false;

  // Check encoded redirect paths without rewriting opaque sharing parameters.
  try {
    const decoded = decodeURIComponent(url.pathname);
    if (/[\\\p{Cc}]/u.test(decoded)) return false;
    const path = new URL(url.origin + decoded).pathname.replace(/\/{2,}/g, "/");
    return !/^\/(?:url|local_url|imgres|aclk|pagead\/aclk|redirect|translate|amp|travel\/clk)(?:[;/]|$)/i.test(path);
  } catch {
    return false;
  }
}

export const createBody = z.strictObject({
  ownerName: text(120),
  businessName: text(160),
  googleReviewUrl: z.string().trim().refine(reviewLink),
});
export const updateBody = createBody.partial().refine(body => Object.keys(body).length > 0);
export const statusBody = z.strictObject({ status: z.enum(["ACTIVE", "INACTIVE"]) });
export const idParam = z.string().regex(/^[a-f\d]{24}$/i);
const positive = z.string().regex(/^[1-9]\d*$/).transform(Number);
export const listQuery = z.strictObject({
  page: positive.pipe(z.int().max(100000)).default(1),
  limit: positive.pipe(z.int().max(100)).default(20),
  search: text(100).optional(),
  status: z.enum(statuses).optional(),
});

export function validate<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) throw new ApiError(400, "INVALID_INPUT", "Invalid client request");
  return result.data;
}
