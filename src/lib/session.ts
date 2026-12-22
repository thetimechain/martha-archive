import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_SECONDS = 12 * 60 * 60;

type Config = { adminToken: string | undefined; sessionSecret: string | undefined; production: boolean };

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Admin sessions: an expiry time signed with SESSION_SECRET. The admin token is part of the signed
 * text, so changing either value ends every session. Null when sign-in must be refused: no admin
 * token, or no SESSION_SECRET in production. Development falls back to a secret that lasts until
 * the process restarts.
 */
export function adminSessions({ adminToken, sessionSecret, production }: Config) {
  const secret = sessionSecret ?? (production ? undefined : randomBytes(32).toString("hex"));
  if (!adminToken || !secret) return null;

  const sign = (expires: number) =>
    createHmac("sha256", secret).update(`admin.${expires}.${digest(adminToken).toString("hex")}`).digest("base64url");

  return {
    accepts: (token: string) => timingSafeEqual(digest(token), digest(adminToken)),
    issue: (now = Date.now()) => {
      const expires = Math.floor(now / 1000) + SESSION_SECONDS;
      return `${expires}.${sign(expires)}`;
    },
    verify: (cookie: string | undefined, now = Date.now()) => {
      const [, expires, signature] = /^(\d{1,12})\.([\w-]+)$/.exec(cookie ?? "") ?? [];
      if (!expires || !signature || Number(expires) * 1000 <= now) return false;
      return timingSafeEqual(digest(signature), digest(sign(Number(expires))));
    },
  };
}
