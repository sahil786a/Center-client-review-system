import { z } from "zod";

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/[^\s/?#]+(?:[/?][^\s#]*)?$/),
  CORS_ORIGIN: z.url({ protocol: /^https?$/ }).refine(
    value => URL.parse(value)?.origin === value
  ).optional(),
});

export const authSchema = z.object({
  JWT_SECRET: z.string().trim().min(32),
  CORS_ORIGIN: envSchema.shape.CORS_ORIGIN.unwrap(),
  NODE_ENV: envSchema.shape.NODE_ENV,
}).refine(c => c.NODE_ENV !== "production" || c.CORS_ORIGIN.startsWith("https://"),
  { path: ["CORS_ORIGIN"] });

export type AuthConfig = z.infer<typeof authSchema>;
export const serverSchema = envSchema.and(authSchema);
