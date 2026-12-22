import { describe, expect, it } from "vitest";
import { SESSION_SECONDS, adminSessions } from "../../src/lib/session.js";

const config = { adminToken: "token", sessionSecret: "secret", production: true };
const now = Date.UTC(2026, 0, 1);

describe("admin sessions", () => {
  const s = adminSessions(config)!;
  const cookie = s.issue(now);

  it("verifies its own cookie until it expires", () => {
    expect(s.verify(cookie, now)).toBe(true);
    expect(s.verify(cookie, now + SESSION_SECONDS * 1000)).toBe(false);
  });
  it("refuses a changed expiry, a changed signature and junk", () => {
    const [expires, signature] = cookie.split(".");
    for (const c of [`${Number(expires) + 60}.${signature}`, `${expires}.x${signature!.slice(1)}`, "token", "", undefined]) {
      expect(s.verify(c, now)).toBe(false);
    }
  });
  it("ends every session when either value changes", () => {
    expect(adminSessions({ ...config, sessionSecret: "other" })!.verify(cookie, now)).toBe(false);
    expect(adminSessions({ ...config, adminToken: "other" })!.verify(cookie, now)).toBe(false);
  });
  it("is off without a token, and off in production without SESSION_SECRET", () => {
    expect(adminSessions({ ...config, adminToken: undefined })).toBeNull();
    expect(adminSessions({ ...config, sessionSecret: undefined })).toBeNull();
    expect(adminSessions({ ...config, sessionSecret: undefined, production: false })).not.toBeNull();
  });
  it("accepts only the admin token", () => {
    expect(["token", "tokem", ""].map(s.accepts)).toEqual([true, false, false]);
  });
});
