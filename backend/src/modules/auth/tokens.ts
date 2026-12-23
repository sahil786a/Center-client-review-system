import { createHash, randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import type { AuthConfig } from "../../config/env.js";
import { ApiError } from "../../shared/errors/api-error.js";
import { ADMIN_ID } from "./models.js";

export const lifetime = 7 * 86400;
const claims = z.object({ sub: z.literal(ADMIN_ID), sid: z.uuid(), exp: z.number().int() });
export const unauthorized = () => new ApiError(401, "UNAUTHORIZED", "Authentication required");
export const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export function tokens(config: AuthConfig) {
  const secure = config.NODE_ENV === "production";
  const options = { httpOnly: true, secure, sameSite: "strict", path: "/" } as const;
  const name = (kind: string) => (secure ? "__Host-" : "") + kind;

  function read(req: Request, kind: "access" | "refresh") {
    const raw = req.cookies[name(kind)];
    try {
      if (typeof raw !== "string") throw unauthorized();
      const payload = jwt.verify(raw, config.JWT_SECRET, {
        algorithms: ["HS256"], issuer: "ccrs", audience: kind,
      });
      return { ...claims.parse(payload), hash: digest(raw) };
    } catch {
      throw unauthorized();
    }
  }

  function issue(sid: string, exp: number) {
    const now = Math.floor(Date.now() / 1000);
    if (exp <= now) throw unauthorized();
    const sign = (audience: string, end: number) => jwt.sign(
      { sid, exp: end }, config.JWT_SECRET,
      { algorithm: "HS256", issuer: "ccrs", subject: ADMIN_ID, audience, jwtid: randomUUID() },
    );
    const accessEnd = Math.min(now + 600, exp);
    const refresh = sign("refresh", exp);
    const access = sign("access", accessEnd);
    return {
      hash: digest(refresh),
      send(res: Response) {
        res.cookie(name("access"), access, { ...options, expires: new Date(accessEnd * 1000) });
        res.cookie(name("refresh"), refresh, { ...options, expires: new Date(exp * 1000) });
        res.status(204).end();
      },
    };
  }

  function clear(res: Response) {
    for (const kind of ["access", "refresh"]) res.clearCookie(name(kind), options);
  }
  return { read, issue, clear };
}
