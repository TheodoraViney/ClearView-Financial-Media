import { brandOrigin, brandPath, type BrandKey } from '@/brands'
import {
  buildRedirectMap,
  normalizeRedirectPath,
  redirectKey,
  redirectLocation,
  type RedirectMap,
} from '@/lib/cms-redirects'
import {
  COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID,
  formerSlugPath,
  type CompanyEngagementSlugs,
} from '@/lib/company-engagement'

import { client } from './client'
import { PROXY_ROUTES_QUERY, REDIRECTS_QUERY } from './queries'

/**
 * How long a loaded redirect set is used before a refresh starts. A stale set keeps serving while it runs.
 * Every warm instance refreshes on its own, so a short TTL multiplies Sanity requests; a new redirect goes live within an hour.
 */
const TTL_MS = 60 * 60_000

/** How long after a failed load the next request may try again. */
const RETRY_MS = 10_000

const FETCH_TIMEOUT_MS = 3_000

/** Each published report's slug, with the summary slugs its Executive Summary answers at. */
export type ExecutiveSummaries = Map<string, Set<string>>

type Loaded = { map: RedirectMap; engagement: CompanyEngagementSlugs; summaries: ExecutiveSummaries; loadedAt: number }

let current: Loaded | null = null
let loading: Promise<void> | null = null
let retryAt = 0

async function load(): Promise<void> {
  try {
    const options = { perspective: 'published', stega: false, useCdn: true, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) } as const
    // The Company Engagement page's slugs load with the redirects (its former slugs are redirects too), and so do the
    // Executive Summary addresses: two requests per load.
    const [documents, { engagement, summaries }] = await Promise.all([
      client.fetch(REDIRECTS_QUERY, {}, options),
      client.fetch(PROXY_ROUTES_QUERY, { id: COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID }, options),
    ])
    const summarySlugs: ExecutiveSummaries = new Map()

    for (const { slug, summary } of summaries) {
      if (slug) {
        summarySlugs.set(slug, (summarySlugs.get(slug) ?? new Set()).add(summary))
      }
    }

    current = {
      map: buildRedirectMap(documents),
      engagement: {
        slug: engagement?.slug ?? null,
        formerSlugs: (engagement?.formerSlugs ?? []).filter((slug): slug is string => typeof slug === 'string'),
      },
      summaries: summarySlugs,
      loadedAt: Date.now(),
    }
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

const loaded = (): Loaded | null => current

/**
 * Keeps the invocation alive until a promise settles: the proxy's `event.waitUntil`. A background refresh started
 * without it can freeze with the instance after the response, and its timeout then fires on the next request.
 */
export type KeepAlive = (promise: Promise<unknown>) => void

/** The redirect set: fresh, stale while a refresh runs, or null when none could be loaded. */
async function redirectSet(keepAlive: KeepAlive): Promise<Loaded | null> {
  if (!current) {
    if (Date.now() < retryAt) {
      return null
    }

    await refresh()

    // Read again: the load above may have set it.
    return loaded()
  }

  if (Date.now() - current.loadedAt > TTL_MS && Date.now() >= retryAt) {
    keepAlive(refresh())
  }

  return current
}

export type CmsRedirect = { location: string; status: 301 | 302 }

/**
 * The CMS redirect (a `redirect` document) for a request on `brand`, or null. The path is matched in normalised form
 * (normalizeRedirectPath), so `/Old%20Page/` matches the source `/old page`. Published documents only, through the
 * anonymous CDN client, cached in memory for an hour.
 */
export async function findCmsRedirect(
  brand: BrandKey,
  url: { pathname: string; search: string; origin: string },
  keepAlive: KeepAlive,
): Promise<CmsRedirect | null> {
  const map = (await redirectSet(keepAlive))?.map
  const entry = map?.get(redirectKey(brand, normalizeRedirectPath(url.pathname)))

  if (!entry) {
    return null
  }

  return {
    location: redirectLocation(entry.target, { brand, origin: url.origin, search: url.search }, brandOrigin),
    status: entry.status,
  }
}

/**
 * The redirect of a ClearView request under one of the Company Engagement page's former slugs (its `formerSlugs` and
 * FORMER_SLUG_SEED): the absolute Location of the same path under the current slug, in ClearView's form (brandPath, so
 * one hop), the query kept. Null for any other path, or while the page's slugs could not be loaded. Same published,
 * hour-cached load as the CMS redirects.
 */
export async function findFormerSlugRedirect(
  url: { pathname: string; search: string; origin: string },
  keepAlive: KeepAlive,
): Promise<string | null> {
  const engagement = (await redirectSet(keepAlive))?.engagement
  const path = engagement ? formerSlugPath(url.pathname, engagement) : null

  if (!path) {
    return null
  }

  // A plain path set on the origin, never resolved against it, so it can never change the host.
  const location = new URL(url.origin)

  location.pathname = brandPath('clearview', path)
  location.search = url.search

  return location.href
}

/**
 * The Executive Summary addresses of the set already loaded (findCmsRedirect runs first on every request), without
 * waiting for a load: null when none could be loaded.
 */
export const loadedExecutiveSummaries = (): ExecutiveSummaries | null => current?.summaries ?? null
