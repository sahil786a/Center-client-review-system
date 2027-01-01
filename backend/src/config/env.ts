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

export type AuthConfig = z.infer<typeof authSchema> & { vercel?: true };

export const appSchema = authSchema.and(z.object({
  PUBLIC_FRONTEND_URL: envSchema.shape.CORS_ORIGIN.unwrap().pipe(z.string().max(255)),
})).refine(c => c.NODE_ENV !== "production" || c.PUBLIC_FRONTEND_URL.startsWith("https://"),
  { path: ["PUBLIC_FRONTEND_URL"] });

export type AppConfig = z.infer<typeof appSchema> & AuthConfig;
export const serverSchema = envSchema.and(appSchema);
