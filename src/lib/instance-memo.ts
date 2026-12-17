/**
 * A short-lived copy, kept by this server instance, of what an async function returned for the same arguments.
 *
 * For published `'use cache: remote'` entries read on every render of a route rendered per request (the archive
 * article, the Company Engagement page, the Categories list). Each read of a remote entry is a billed Runtime Cache
 * read and an Observability event, while a hot instance serves the same few entries to request after request. With
 * this in front, an instance reads each entry about once per `ttlMs`.
 *
 * - Only where the render is per request and never stored. A prerendered or regenerated page must call the cached
 *   function itself: that call is what carries the entry's cache tags and cacheLife to the page.
 * - A publish reaches the remote entry at once, as before (its sync tags expire), and an instance's copy up to
 *   `ttlMs` later.
 * - Only a value already read is kept. A read in progress belongs to the request that started it, so a request that
 *   ends early cannot fail another; concurrent first calls each read. A failed read is not kept.
 * - Kept values are shared between requests: callers must not change them.
 * - The clock is `performance.now()`, which Cache Components does not treat as request data.
 * - At most `maxEntries` copies: the oldest goes first.
 */
/** How long an instance keeps its copy. A publish or unpublish reaches these routes up to this much later. */
export const INSTANCE_MEMO_TTL_MS = 60 * 60_000

export function instanceMemo<Args extends string[], Result>(
  run: (...args: Args) => Promise<Result>,
  { ttlMs, maxEntries }: { ttlMs: number; maxEntries: number },
): (...args: Args) => Promise<Result> {
  const kept = new Map<string, { value: Result; expires: number }>()

  return async (...args) => {
    const key = JSON.stringify(args)
    const hit = kept.get(key)

    if (hit && hit.expires > performance.now()) {
      return hit.value
    }

    const value = await run(...args)

    kept.delete(key)
    kept.set(key, { value, expires: performance.now() + ttlMs })

    while (kept.size > maxEntries) {
      kept.delete(kept.keys().next().value as string)
    }

    return value
  }
}
