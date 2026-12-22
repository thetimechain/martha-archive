import { LRUCache } from "lru-cache";

export const apiCache = new LRUCache<string, object>({
  max: 500,
  ttl: 1000 * 60 * 5,
});

/**
 * Keeps one async value for `ttlMs`. Callers that arrive during a fetch share it, and a failed
 * fetch is not kept.
 */
export function memoizeWithTtl<T>(fn: () => Promise<T>, ttlMs: number): () => Promise<T> {
  let kept: { value: T; until: number } | null = null;
  let pending: Promise<T> | null = null;
  return () => {
    if (kept && kept.until > Date.now()) return Promise.resolve(kept.value);
    pending ??= fn()
      .then((value) => {
        kept = { value, until: Date.now() + ttlMs };
        return value;
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  };
}
