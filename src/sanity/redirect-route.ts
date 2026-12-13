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
import { COMPANY_ENGAGEMENT_SLUGS_QUERY, REDIRECTS_QUERY } from './queries'

/** How long a loaded redirect set is used before a refresh starts. A stale set keeps serving while it runs. */
const TTL_MS = 60_000

/** How long after a failed load the next request may try again. */
const RETRY_MS = 10_000

const FETCH_TIMEOUT_MS = 3_000

type Loaded = { map: RedirectMap; engagement: CompanyEngagementSlugs; loadedAt: number }

let current: Loaded | null = null
let loading: Promise<void> | null = null
let retryAt = 0

async function load(): Promise<void> {
  try {
    const options = { perspective: 'published', stega: false, useCdn: true, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) } as const
    // The Company Engagement page's slugs load with the redirects: its former slugs are redirects too.
    const [documents, engagement] = await Promise.all([
      client.fetch(REDIRECTS_QUERY, {}, options),
      client.fetch(COMPANY_ENGAGEMENT_SLUGS_QUERY, { id: COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID }, options),
    ])

    current = {
      map: buildRedirectMap(documents),
      engagement: {
        slug: engagement?.slug ?? null,
        formerSlugs: (engagement?.formerSlugs ?? []).filter((slug): slug is string => typeof slug === 'string'),
      },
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

/** The redirect set: fresh, stale while a refresh runs, or null when none could be loaded. */
async function redirectSet(): Promise<Loaded | null> {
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

  return current
}

/**
 * The Company Engagement page's published slug and former slugs, from the same minute-cached load as the redirects, or
 * null while they could not be loaded.
 */
export async function companyEngagementSlugs(): Promise<CompanyEngagementSlugs | null> {
  return (await redirectSet())?.engagement ?? null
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
  const map = (await redirectSet())?.map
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
 * minute-cached load as the CMS redirects.
 */
export async function findFormerSlugRedirect(url: { pathname: string; search: string; origin: string }): Promise<string | null> {
  const engagement = (await redirectSet())?.engagement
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
