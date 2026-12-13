import type { BrandKey } from '@/brands'
import { isEditorialBrandKey } from '@/brands'
import { CATEGORIES_PATH, pageCount, parseCategoriesState } from '@/lib/categories'
import { ukToday } from '@/lib/dates'
import {
  companyEngagementPath,
  FIRST_PAGES,
  PAGE_PARAMS,
  parseCompanyEngagementState,
  type PagedList,
} from '@/lib/company-engagement'
import { AWARDS_LISTING_PATH, EVENT_LISTING_PATHS, RESEARCH_LISTING_PATH, RESEARCH_PREFIX_LISTING_PATH } from '@/lib/links'
import { SEARCH_MAX_PAGE, SEARCH_PATH, parseSearchState } from '@/lib/search-page'
import { parseListingPage, type RawSearchParams, type SharedListingsTab } from '@/lib/shared-listings'

import { resolveCategoriesFilters } from './categories-view'
import { client } from './client'
import { toCompanyEngagementContext, type CompanyEngagementData } from './company-engagement-view'
import {
  CATEGORIES_FILTER_OPTIONS_QUERY,
  CATEGORIES_TOTAL_QUERY,
  COMPANY_ENGAGEMENT_QUERY,
  SHARED_LISTINGS_RECORDS_QUERY,
} from './queries'
import { companyEngagementSlugs } from './redirect-route'
import { isPastListingEnd, type SharedListingsRecords } from './shared-listings-view'

/*
 * A listing page past the last one (`/categories?page=999`) is a 404. The routes read `?page=` from searchParams, so
 * they render after the layout has streamed and their own notFound() goes out as a 200 with a noindex tag. The proxy
 * asks the same question first, with the same parsing and the same records, and rewrites those URLs to the brand's
 * Page not found with a real 404 status. Page 1, and anything the parsers read as page 1, is never checked.
 */

const PUBLISHED = { perspective: 'published', stega: false, useCdn: true } as const

/** The shared listings paths on ClearView and the tab each opens (src/app/sites/[brand]/events-category, resource-categories, resource). */
const SHARED_LISTING_TABS: Record<string, SharedListingsTab> = {
  [AWARDS_LISTING_PATH]: 'awards',
  [EVENT_LISTING_PATHS.summit]: 'events',
  [EVENT_LISTING_PATHS.briefing]: 'events',
  [EVENT_LISTING_PATHS.webinar]: 'events',
  [RESEARCH_LISTING_PATH]: 'research',
  [RESEARCH_PREFIX_LISTING_PATH]: 'research',
}

/** The query parameters of the Company Engagement page's lists, each its own page. */
const COMPANY_PAGE_PARAMS: readonly string[] = Object.values(PAGE_PARAMS)

/** The query as the pages receive it: one value as a string, a repeated parameter as an array. */
function rawParams(search: URLSearchParams): RawSearchParams {
  return Object.fromEntries(
    [...new Set(search.keys())].map((key) => {
      const values = search.getAll(key)
      return [key, values.length === 1 ? values[0] : values]
    }),
  )
}

/** How long a loaded result is used before a refresh starts. A stale copy keeps serving while it runs. */
const RECORDS_TTL_MS = 60_000

/** The most results kept: the Categories totals are one per filter combination, so a crawler could add many. */
const MAX_ENTRIES = 500

const entries = new Map<string, { data: unknown; loadedAt: number }>()
const loading = new Map<string, Promise<unknown>>()

function load<T>(key: string, fetch: () => Promise<T>): Promise<T> {
  let pending = loading.get(key) as Promise<T> | undefined

  if (!pending) {
    pending = fetch()
      .then((data) => {
        // Re-inserted, so the Map's order is oldest load first and the oldest goes when it is full.
        entries.delete(key)
        entries.set(key, { data, loadedAt: Date.now() })

        if (entries.size > MAX_ENTRIES) {
          entries.delete(entries.keys().next().value as string)
        }

        return data
      })
      .finally(() => {
        loading.delete(key)
      })
    loading.set(key, pending)
  }

  return pending
}

/**
 * A query result kept in this proxy instance's memory for a minute, like the redirect set (src/sanity/redirect-route.ts),
 * so a crawler walking `?page=2…999999` costs one Sanity request per list a minute, not one per URL. The page numbers
 * are never part of the key: only what the count depends on. One load at a time per key; a stale copy is served while
 * it refreshes, and kept when the refresh fails. Within a minute after a publish the proxy may count the old list: a new
 * last page can be a 404 for up to a minute, a removed one falls to the page's own 200 with noindex.
 */
async function remembered<T>(key: string, fetch: () => Promise<T>): Promise<T> {
  const entry = entries.get(key)

  if (!entry) {
    return load(key, fetch)
  }

  if (Date.now() - entry.loadedAt > RECORDS_TTL_MS) {
    void load(key, fetch).catch(() => {})
  }

  return entry.data as T
}

/** The Categories page: the filter set's total, as the route counts it (CATEGORIES_TOTAL_QUERY). */
async function isPastCategoriesEnd(brand: BrandKey, params: RawSearchParams): Promise<boolean> {
  const state = parseCategoriesState(params)

  if (state.page <= 1) {
    return false
  }

  const options = await remembered(`categories-options:${brand}`, () =>
    client.fetch(CATEGORIES_FILTER_OPTIONS_QUERY, { brand }, PUBLISHED),
  )
  const filters = resolveCategoriesFilters(state, options)
  const { topicIds, regionIds, categoryId } = filters
  // Keyed by the resolved ids (sorted by resolveCategoriesFilters), so unknown slugs in the URL add no entries.
  const key = `categories-total:${brand}:${topicIds.join(',')}:${regionIds.join(',')}:${categoryId}`
  const total = await remembered(key, () =>
    client.fetch(CATEGORIES_TOTAL_QUERY, { brand, topicIds, regionIds, categoryId }, PUBLISHED),
  )

  return filters.state.page > pageCount(total)
}

/**
 * The shared listings: the open tab's records, ranked and filtered as the route does. Today is the UK date now; the
 * route's is cached for up to an hour, so only in the hour after UK midnight can the two count a status filter
 * differently, and then the page decides as before.
 */
async function isPastSharedListingEnd(tab: SharedListingsTab, params: RawSearchParams): Promise<boolean> {
  if (parseListingPage(params) <= 1) {
    return false
  }

  // Typed as the route's records, which may carry stega in draft mode; these are fetched without it.
  const data = (await remembered(`shared-listings:${tab}`, () =>
    client.fetch(SHARED_LISTINGS_RECORDS_QUERY, { tab }, PUBLISHED),
  )) as SharedListingsRecords

  return isPastListingEnd({ tab, params, today: ukToday(), data })
}

/**
 * The Company Engagement page (ClearView, at its editable slug): any of its lists past its last page, as the route
 * decides it (toCompanyEngagementContext, null past the end). Every list on page 1 is never checked.
 */
async function isPastCompanyEngagementEnd(slug: string, params: RawSearchParams): Promise<boolean> {
  const { pages } = parseCompanyEngagementState(params, [], companyEngagementPath(slug))

  if ((Object.keys(PAGE_PARAMS) as PagedList[]).every((list) => pages[list] === FIRST_PAGES[list])) {
    return false
  }

  // Every company and the records naming them, about 1 MB. Typed as the route's records, which may carry stega in
  // draft mode; these are fetched without it.
  const data = (await remembered('company-engagement', () =>
    client.fetch(COMPANY_ENGAGEMENT_QUERY, { brand: 'clearview' }, PUBLISHED),
  )) as CompanyEngagementData

  return toCompanyEngagementContext({ data, blocks: null, params, slug }) === null
}

/**
 * Search: past SEARCH_MAX_PAGE, or a later page without a term, as the route refuses them before asking Algolia. A
 * page past the last one with results is left to the route (a 200 with noindex): knowing it would cost the proxy an
 * Algolia request of its own.
 */
function isPastSearchEnd(params: RawSearchParams): boolean {
  const state = parseSearchState(params)

  return state.page > SEARCH_MAX_PAGE || (!state.q && state.page > 1)
}

/**
 * Whether the proxy should answer 404 for a listing URL before rendering. `pathname` is the brand's path without its
 * trailing slash. False for any other path and on a query failure, so the page decides as before.
 */
export async function isPastLastListingPage(pathname: string, search: URLSearchParams, brand: BrandKey): Promise<boolean> {
  const companyPage = brand === 'clearview' && COMPANY_PAGE_PARAMS.some((key) => search.has(key))

  if (!search.has('page') && !companyPage) {
    return false
  }

  const params = rawParams(search)

  try {
    if (companyPage) {
      const slug = (await companyEngagementSlugs())?.slug

      if (slug && pathname === companyEngagementPath(slug)) {
        return await isPastCompanyEngagementEnd(slug, params)
      }
    }

    if (pathname === SEARCH_PATH) {
      return isPastSearchEnd(params)
    }

    if (pathname === CATEGORIES_PATH && isEditorialBrandKey(brand)) {
      return await isPastCategoriesEnd(brand, params)
    }

    const tab = brand === 'clearview' ? SHARED_LISTING_TABS[pathname] : undefined

    return tab ? await isPastSharedListingEnd(tab, params) : false
  } catch {
    return false
  }
}
