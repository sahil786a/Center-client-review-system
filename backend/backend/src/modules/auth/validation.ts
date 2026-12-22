import { z } from "zod";

export const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(1).refine(value => Buffer.byteLength(value) <= 72),
});

export const seedCredentials = credentials.extend({
  password: credentials.shape.password.min(15),
});
