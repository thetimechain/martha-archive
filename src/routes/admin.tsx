import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { desc } from "drizzle-orm";
import { Layout } from "../views/components/Layout.js";
import { db } from "../db/client.js";
import { importRuns } from "../db/schema.js";
import { fetchLastImport, fetchRowCounts } from "../db/queries.js";
import { env } from "../lib/env.js";
import { adminSessions, SESSION_SECONDS } from "../lib/session.js";
import { rateLimit } from "../middleware/rate-limit.js";
import { sameOriginOnly } from "../middleware/same-origin.js";

export const adminRoute = new Hono();

const COOKIE = "admin_session";
const production = env.NODE_ENV === "production";
const sessions = adminSessions({ adminToken: env.ADMIN_TOKEN, sessionSecret: env.SESSION_SECRET, production });

adminRoute.use("/admin/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});

function loginPage(c: Context, status: 200 | 401 | 503, message?: string) {
  return c.html(
    <Layout title="Admin sign-in" noindex>
      <div class="page prose-column">
        <h1>Admin sign-in</h1>
        {message && <p class="notice" role="alert">{message}</p>}
        {status !== 503 && (
          <form method="post" action="/admin/login">
            <p>
              <label for="token">Admin token</label>
              <input id="token" name="token" type="password" autocomplete="current-password" required />
            </p>
            <button type="submit">Sign in</button>
          </form>
        )}
      </div>
    </Layout>,
    status,
  );
}

const refused = (c: Context) => loginPage(c, 503, "Sign-in is off. The server needs both ADMIN_TOKEN and SESSION_SECRET.");

adminRoute.get("/admin/login", (c) => (sessions ? loginPage(c, 200) : refused(c)));

// Five tries, then one more every three minutes.
adminRoute.post("/admin/login", rateLimit({ burst: 5, perSecond: 1 / 180 }), sameOriginOnly, bodyLimit({ maxSize: 4096, onError: (c) => c.text("Too large.\n", 413) }), async (c) => {
  if (!sessions) return refused(c);
  const { token } = await c.req.parseBody().catch(() => ({ token: undefined }));
  if (typeof token !== "string" || !sessions.accepts(token)) return loginPage(c, 401, "That token is not right.");
  setCookie(c, COOKIE, sessions.issue(), {
    httpOnly: true,
    secure: production,
    sameSite: "Strict",
    path: "/admin",
    maxAge: SESSION_SECONDS,
  });
  // The cookie this replaced held the token itself.
  deleteCookie(c, "admin", { path: "/" });
  return c.redirect("/admin", 303);
});

adminRoute.get("/admin", async (c) => {
  if (!sessions?.verify(getCookie(c, COOKIE))) return c.redirect("/admin/login", 302);

  const [counts, last, recent] = await Promise.all([
    fetchRowCounts(),
    fetchLastImport(),
    db.select().from(importRuns).orderBy(desc(importRuns.id)).limit(5),
  ]);

  return c.html(
    <Layout title="Admin" noindex>
      <div class="page admin">
        <h1 class="display">Admin</h1>
        <section>
          <h2 class="display-smaller">Last import</h2>
          <p>
            {last ? (
              <>
                Run <strong>#{last.id}</strong> · started {last.startedAt.toISOString()} · finished{" "}
                {last.finishedAt?.toISOString() ?? "(running)"}
              </>
            ) : (
              <>No import has run yet.</>
            )}
          </p>
        </section>
        <section>
          <h2 class="display-smaller">Row counts</h2>
          <table>
            <thead>
              <tr>
                <th>Table</th>
                <th>Rows</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(counts).map(([k, v]) => (
                <tr>
                  <td>{k}</td>
                  <td>{v.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section>
          <h2 class="display-smaller">Recent runs</h2>
          <table>
            <thead>
              <tr>
                <th>Run</th>
                <th>Started</th>
                <th>Errors</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((r) => (
                <tr>
                  <td>#{r.id}</td>
                  <td>{r.startedAt.toISOString()}</td>
                  <td>{r.errors.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </Layout>,
  );
});
