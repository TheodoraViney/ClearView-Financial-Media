import { brandOrigin, type BrandKey } from '@/brands'
import {
  buildRedirectMap,
  normalizeRedirectPath,
  redirectKey,
  redirectLocation,
  type RedirectMap,
} from '@/lib/cms-redirects'

import { client } from './client'
import { REDIRECTS_QUERY } from './queries'

/** How long a loaded redirect set is used before a refresh starts. A stale set keeps serving while it runs. */
const TTL_MS = 60_000

/** How long after a failed load the next request may try again. */
const RETRY_MS = 10_000

const FETCH_TIMEOUT_MS = 3_000

let current: { map: RedirectMap; loadedAt: number } | null = null
let loading: Promise<void> | null = null
let retryAt = 0

async function load(): Promise<void> {
  try {
    const documents = await client.fetch(
      REDIRECTS_QUERY,
      {},
      { perspective: 'published', stega: false, useCdn: true, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
    )

    current = { map: buildRedirectMap(documents), loadedAt: Date.now() }
  } catch (error) {
    // The last good set stays; without one, requests fall through to the site until a retry succeeds.
    retryAt = Date.now() + RETRY_MS
    console.warn('[redirects] load failed', error)
  }
}

function refresh(): Promise<void> {
  loading ??= load().finally(() => {
    loading = null
  })

  return loading
}

const loaded = (): RedirectMap | null => current?.map ?? null

/** The redirect set: fresh, stale while a refresh runs, or null when none could be loaded. */
async function redirectMap(): Promise<RedirectMap | null> {
  if (!current) {
    if (Date.now() < retryAt) {
      return null
    }

    await refresh()

    // Read again: the load above may have set it.
    return loaded()
  }

  if (Date.now() - current.loadedAt > TTL_MS && Date.now() >= retryAt) {
    void refresh()
  }

  return current.map
}

export type CmsRedirect = { location: string; status: 301 | 302 }

/**
 * The CMS redirect (a `redirect` document) for a request on `brand`, or null. The path is matched in normalised form
 * (normalizeRedirectPath), so `/Old%20Page/` matches the source `/old page`. Published documents only, through the
 * anonymous CDN client, cached in memory for a minute.
 */
export async function findCmsRedirect(
  brand: BrandKey,
  url: { pathname: string; search: string; origin: string },
): Promise<CmsRedirect | null> {
  const map = await redirectMap()
  const entry = map?.get(redirectKey(brand, normalizeRedirectPath(url.pathname)))

  if (!entry) {
    return null
  }

  return {
    location: redirectLocation(entry.target, { brand, origin: url.origin, search: url.search }, brandOrigin),
    status: entry.status,
  }
}
