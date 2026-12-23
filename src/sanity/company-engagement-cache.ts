import { cacheLife } from 'next/cache'
import { cache } from 'react'

import {
  companyEngagementPath,
  PAGE_PARAMS,
  type PagedList,
  parseCompanyEngagementState,
  type CompanyEngagementState,
  type RawSearchParams,
} from '@/lib/company-engagement'
import { INSTANCE_MEMO_TTL_MS, instanceMemo } from '@/lib/instance-memo'

import {
  companyEngagementIndex,
  companyEngagementListKeys,
  companyEngagementListPage,
  companyEngagementLists,
  type CompanyEngagementIndex,
  type CompanyEngagementListPage,
  type CompanyEngagementLists,
  type CompanyEngagementView,
} from './company-engagement-view'
import { cachedSanity, type DynamicFetchOptions } from './live'
import { COMPANY_ENGAGEMENT_QUERY } from './queries'

/*
 * The Company Engagement page's lists, cached as what the page renders rather than as records. The records
 * (COMPANY_ENGAGEMENT_QUERY) are hundreds of kilobytes and every list is computed from all of them, while a request
 * shows twelve cards per list. Published reads keep two kinds of entry, both `use cache: remote` like cachedSanity
 * (src/sanity/live.ts), so every server instance shares them:
 *
 * - the index (the Year filter's options, the directory's size and each list's unfiltered page count), one entry, read
 *   on every request to validate the URL state before any list is read;
 * - one list's open page (companyEngagementListKeys: only the inputs that list depends on), one entry per list and
 *   key. A URL may carry a page for every list, so the URL states multiply (pagination links open one list's page at a
 *   time, but such URLs are still answered); a list's key does not, and a URL that differs only in another list's page
 *   reuses this list's entry.
 *
 * The records are read inside them only when an entry is missing, through cachedSanity, whose Sanity sync tags carry
 * over to the outer entry: publishing a company, an awards edition, an event, a report or a post expires the index
 * and every list page through Sanity Live as before. Draft mode and any other perspective read the records directly and
 * compute the same, so editors keep live updates and click-to-edit (stega) exactly as before.
 */

const PUBLISHED: DynamicFetchOptions = { perspective: 'published', stega: false }

// `default` is next-sanity's `sanity` profile here (next.config.ts `cacheLife.default`), the one cachedSanity's entries
// get: no time-based revalidation to speak of (a year), so an entry lives until a publish expires its sync tags.

async function readLists(slug: string, options: DynamicFetchOptions): Promise<CompanyEngagementLists> {
  const { data } = await cachedSanity({ query: COMPANY_ENGAGEMENT_QUERY, params: { brand: 'clearview' }, ...options })

  return companyEngagementLists(data, slug)
}

async function cachedIndex(slug: string): Promise<CompanyEngagementIndex> {
  'use cache: remote'
  cacheLife('default')

  return companyEngagementIndex(await readLists(slug, PUBLISHED))
}

// Null for a page past the list's end: the 404 is the route's, never thrown in here.
async function cachedListPage(slug: string, key: string): Promise<CompanyEngagementListPage | null> {
  'use cache: remote'
  cacheLife('default')

  return companyEngagementListPage(await readLists(slug, PUBLISHED), key)
}

// The page renders per request (it depends on searchParams) and is never stored, so an instance may keep its own
// short copy of these entries (src/lib/instance-memo.ts): the index and the lists bots do not page through are the
// same on every request. A publish shows up to an hour later. The cap covers every list page of a few filter states.
const INSTANCE_COPY = { ttlMs: INSTANCE_MEMO_TTL_MS, maxEntries: 500 }

// Per request: generateMetadata and the page ask for the same entries, which are read once.
const publishedIndex = cache(instanceMemo(cachedIndex, INSTANCE_COPY))
const publishedListPage = cache(instanceMemo(cachedListPage, INSTANCE_COPY))

export type CompanyEngagementResult = { state: CompanyEngagementState; years: string[]; view: CompanyEngagementView }

const LISTS = Object.keys(PAGE_PARAMS) as PagedList[]

/**
 * The URL state of a request and the open page of each list, or null for a page past the end of any list, shown on
 * the page or not (a 404). Brand is always ClearView: the page exists there only. `slug` is the page's current slug.
 */
export async function loadCompanyEngagement(
  slug: string,
  params: RawSearchParams,
  options: DynamicFetchOptions,
): Promise<CompanyEngagementResult | null> {
  const published = options.perspective === 'published' && !options.stega && options.variant === undefined
  const lists = published ? null : await readLists(slug, options)
  const index = lists ? companyEngagementIndex(lists) : await publishedIndex(slug)
  const state = parseCompanyEngagementState(params, index.years, companyEngagementPath(slug))
  const keys = companyEngagementListKeys(state)

  // Past the end without filters is past it under any filters; a list the Activity filter hides has one empty page.
  if (LISTS.some((list) => state.pages[list] > (keys[list] === null ? 1 : index.pageLimits[list]))) {
    return null
  }

  const pages = await Promise.all(
    LISTS.map((list) => {
      const key = keys[list]

      return key === null ? null : lists ? companyEngagementListPage(lists, key) : publishedListPage(slug, key)
    }),
  )

  if (LISTS.some((list, position) => keys[list] !== null && pages[position] === null)) {
    return null
  }

  const page = Object.fromEntries(LISTS.map((list, position) => [list, pages[position]]))

  return {
    state,
    years: index.years,
    view: { directoryTotal: index.directoryTotal, ...page } as CompanyEngagementView,
  }
}
