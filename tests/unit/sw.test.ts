import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => (process.env.DATABASE_URL ??= "postgres://nobody@127.0.0.1:9/none"));
const { mobileSwRoute } = await import("../../src/routes/mobile-sw.js");
const { mobileRoute } = await import("../../src/routes/mobile.js");

type Listener = (e: unknown) => void;
const HOST = "https://x.test";
const SHELL = "__CACHE_VERSION__-shell";

/** The worker as it is on disk, with just enough of a browser around it. */
function load({ online = true } = {}) {
  const listeners: Record<string, Listener> = {};
  const deleted: string[] = [];
  const stores = new Map<string, Map<string, Response>>();
  const modes: string[] = [];
  class FakeRequest {
    method = "GET";
    url: string;
    cache: string;
    mode: string;
    constructor(url: string, init: { cache?: string; mode?: string } = {}) {
      this.url = new URL(url, HOST).href;
      this.cache = init.cache ?? "default";
      this.mode = init.mode ?? "no-cors";
    }
  }
  const href = (r: FakeRequest | string) => (typeof r === "string" ? new URL(r, HOST).href : r.url);
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    return {
      addAll: async (rs: FakeRequest[]) => rs.forEach((r) => (modes.push(r.cache), store.set(r.url, new Response("saved")))),
      put: async (r: FakeRequest, res: Response) => void store.set(r.url, res),
      keys: async () => [...store.keys()].map((url) => ({ url })),
      delete: async (r: { url: string }) => store.delete(r.url),
    };
  };
  const caches = {
    open,
    match: async (r: FakeRequest | string) => [...stores.values()].map((s) => s.get(href(r))).find(Boolean)?.clone(),
    keys: async () => [...stores.keys(), "martha-old-shell", "other"],
    delete: async (k: string) => void deleted.push(k),
  };
  vm.runInNewContext(readFileSync("public/m/sw.js", "utf8"), {
    self: { addEventListener: (n: string, f: Listener) => (listeners[n] = f), skipWaiting() {}, clients: { claim() {} }, location: { origin: HOST } },
    caches,
    fetch: async () => {
      if (!online) throw new TypeError("offline");
      return new Response("fetched");
    },
    Request: FakeRequest,
    Response,
    URL,
  });
  const fire = async (name: string, props: object = {}) => {
    const waits: Promise<unknown>[] = [];
    const wait = (p: Promise<unknown>) => void waits.push(p);
    listeners[name]!({ ...props, waitUntil: wait, respondWith: wait });
    return (await Promise.all(waits))[0] as Response | undefined;
  };
  const get = (url: string, mode?: string) => fire("fetch", { request: new FakeRequest(url, { mode }) });
  return { stores, modes, deleted, fire, get };
}

describe("the phone app's service worker", () => {
  it("precaches past the HTTP cache", async () => {
    const sw = load();
    await sw.fire("install");
    expect([...sw.stores.get(SHELL)!.keys()]).toContain(`${HOST}/m/`);
    expect(new Set(sw.modes)).toEqual(new Set(["reload"]));
  });
  it("keeps the last 200 photographs in a cache that outlives a release", async () => {
    const sw = load();
    for (let i = 0; i < 210; i++) await sw.get(`/static/episode-images/${i}.jpg`);
    const images = sw.stores.get("martha-images")!;
    expect(images.size).toBe(200);
    expect(images.has(`${HOST}/static/episode-images/209.jpg`)).toBe(true);
    expect(sw.stores.has(SHELL)).toBe(false);
    await sw.fire("activate");
    expect(sw.deleted).toEqual(["martha-old-shell"]);
  });
  it("opens any app address from the saved shell when offline", async () => {
    const sw = load({ online: false });
    await sw.fire("install");
    expect(await (await sw.get("/m/episode/msl-s06e060", "navigate"))!.text()).toBe("saved");
    expect((await sw.get("/static/episode-images/none.jpg"))!.status).toBe(503);
  });
  it("leaves other hosts alone", async () => {
    expect(await load().get("https://images.test/static/a.jpg")).toBeUndefined();
  });
  it("is served with a version that covers the page it precaches", async () => {
    const version = async () => /martha-[0-9a-f]{10}/.exec(await (await mobileSwRoute.request("/static/m/sw.js")).text())?.[0];
    const before = await version();
    expect(before).toBeTruthy();
    const page = vi.spyOn(mobileRoute, "request").mockResolvedValue(new Response("a new shell"));
    expect(await version()).not.toBe(before);
    page.mockRestore();
  });
});
