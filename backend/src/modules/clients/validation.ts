import { z } from "zod";
import { ApiError } from "../../shared/errors/api-error.js";
import { statuses } from "./model.js";

const text = (max: number) => z.string().trim().min(1).max(max)
  .regex(/^[^\p{Cc}\p{Cf}<>]+$/u).transform(value => value.normalize("NFC").replace(/\s+/gu, " "));

function reviewLink(value: string) {
  const url = URL.parse(value);
  if (!url || url.protocol !== "https:" || url.username || url.password ||
      url.port || url.hash || /[\s\\]/u.test(value)) return false;
  if (url.hostname === "g.page") {
    return /^\/r\/[\w-]+\/review\/?$/.test(url.pathname) && !url.search;
  }
  return url.hostname === "search.google.com" && url.pathname === "/local/writereview"
    && /^\?placeid=[\w-]+$/.test(url.search);
}

export const createBody = z.strictObject({
  ownerName: text(120),
  businessName: text(160),
  googleReviewUrl: z.string().trim().max(2048).refine(reviewLink),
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
