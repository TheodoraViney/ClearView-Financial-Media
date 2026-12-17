import type { Metadata } from 'next'
import { draftMode } from 'next/headers'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { categoriesPageDocumentId, type EditorialBrandKey } from '@/brands'
import { PageBlocks } from '@/components/blocks/PageBlocks'
import { JsonLd } from '@/components/ui/JsonLd'
import { PreviewLoading } from '@/components/ui/PreviewLoading'
import {
  CATEGORIES_PATH,
  categoriesHref,
  hasFilters,
  pageCount,
  pageRange,
  parseCategoriesState,
  type CategoriesState,
  type RawSearchParams,
} from '@/lib/categories'
import { INSTANCE_MEMO_TTL_MS, instanceMemo } from '@/lib/instance-memo'
import { jsonLdGraph } from '@/lib/json-ld'

import { fetchAdUnits } from './brand-title'
import {
  articleListingHrefs,
  categoriesHeading,
  findPageHero,
  resolveCategoriesFilters,
  toCategoriesHeading,
} from './categories-view'
import { absoluteUrl, breadcrumbList, itemList } from './json-ld'
import { cachedNow, cachedSanity, cachedUkToday, getDynamicFetchOptions, type DynamicFetchOptions } from './live'
import { heroIntroText } from './page-hero'
import { CATEGORIES_LATEST_QUERY, CATEGORIES_OLDEST_QUERY, CATEGORIES_PAGE_QUERY, CATEGORIES_TOTAL_QUERY } from './queries'
import { pageMetadata } from './seo'

/*
 * The articles list page of an editorial brand, filtered and paged by the URL (src/lib/categories.ts), rendered by
 * /categories (`page-categories-{brand}`), which takes precedence over [slug] for its page document. The page
 * document is built from blocks (src/sanity/categories-view.ts): a Two columns block in the article page's layout
 * (`sidebar="rail"`: Top banner, page heading, articles list, related topics; Side banner, Most read, which loads its
 * own list). The loader resolves the URL state and the list and hands them to the blocks as `articles`. Without its
 * page document the route is a 404.
 *
 * The queries stay cached per filter combination by cachedSanity; slugs are resolved to known ids first, so a made-up
 * slug adds no cache entry, and the ids are sorted, so reordering them adds none either. A page past the end is a 404
 * decided by the filter set's cached total, so a made-up page number adds no list query. ClearView has no list: the
 * route answers 404 there before calling in.
 */

export type ArticleListingRouteProps = {
  brand: EditorialBrandKey
  searchParams: RawSearchParams
}

const PUBLISHED: DynamicFetchOptions = { perspective: 'published', stega: false }

const isPublished = (options: DynamicFetchOptions) =>
  options.perspective === 'published' && !options.stega && options.variant === undefined

/**
 * The page document and its filter options. Null when the page does not exist on the brand. `$today` is for the
 * blocks' fills (BLOCKS_PROJECTION); the list blocks themselves do not use it.
 */
async function fetchPageData(brand: EditorialBrandKey, today: string, options: DynamicFetchOptions) {
  const data = isPublished(options) ? await publishedPageData(brand, today) : await readPageData(brand, today, options)

  return data.page ? { data, doc: data.page } : null
}

async function readPageData(brand: EditorialBrandKey, today: string, options: DynamicFetchOptions) {
  const { data } = await cachedSanity({
    query: CATEGORIES_PAGE_QUERY,
    params: { brand, id: categoriesPageDocumentId(brand), today },
    ...options,
  })

  return data
}

// The list renders per request (it depends on searchParams) and is never stored, so an instance may keep its own
// short copy of the published page document (src/lib/instance-memo.ts), the same for every filter state, and of the
// list and total below. A publish shows up to an hour later. Key: brand and today, every parameter of the query.
const publishedPageData = instanceMemo(
  (brand: EditorialBrandKey, today: string) => readPageData(brand, today, PUBLISHED),
  { ttlMs: INSTANCE_MEMO_TTL_MS, maxEntries: 10 },
)

type FilterParams = { brand: EditorialBrandKey; topicIds: string[]; regionIds: string[]; categoryId: string }
type ListParams = FilterParams & { start: number; end: number }

async function queryTotal(params: FilterParams, options: DynamicFetchOptions) {
  const { data } = await cachedSanity({ query: CATEGORIES_TOTAL_QUERY, params, ...options })

  return data
}

async function queryList(sort: CategoriesState['sort'], params: ListParams, options: DynamicFetchOptions) {
  const { data } = await cachedSanity({
    query: sort === 'oldest' ? CATEGORIES_OLDEST_QUERY : CATEGORIES_LATEST_QUERY,
    params,
    ...options,
  })

  return data
}

// The same per-instance copy for the published list and total. The key is every query parameter (brand included),
// serialised by the caller in one fixed order. The cap holds a few hundred filter states of a few kilobytes each.
const publishedTotal = instanceMemo(
  (params: string) => queryTotal(JSON.parse(params) as FilterParams, PUBLISHED),
  { ttlMs: INSTANCE_MEMO_TTL_MS, maxEntries: 200 },
)
const publishedList = instanceMemo(
  (sort: string, params: string) => queryList(sort === 'oldest' ? 'oldest' : 'latest', JSON.parse(params) as ListParams, PUBLISHED),
  { ttlMs: INSTANCE_MEMO_TTL_MS, maxEntries: 200 },
)

const totalKey = ({ brand, topicIds, regionIds, categoryId }: FilterParams) =>
  JSON.stringify({ brand, topicIds, regionIds, categoryId })
const listKey = ({ brand, topicIds, regionIds, categoryId, start, end }: ListParams) =>
  JSON.stringify({ brand, topicIds, regionIds, categoryId, start, end })

function readTotal(params: FilterParams, options: DynamicFetchOptions) {
  return isPublished(options) ? publishedTotal(totalKey(params)) : queryTotal(params, options)
}

function readList(sort: CategoriesState['sort'], params: ListParams, options: DynamicFetchOptions) {
  return isPublished(options) ? publishedList(sort, listKey(params)) : queryList(sort, params, options)
}

/**
 * Filtered or re-sorted lists are noindex and point at the base list; plain pages 2 and up are their own canonical.
 * The title is the heading category's or topic's, else the document title; the description the heading's intro (the
 * term's description, else the page heading block's intro).
 */
export async function articleListingMetadata({ brand, searchParams }: ArticleListingRouteProps): Promise<Metadata> {
  const state = parseCategoriesState(searchParams)
  const result = await fetchPageData(brand, await cachedUkToday(), PUBLISHED)

  if (!result) {
    return {}
  }

  const { data, doc } = result
  const filtered = hasFilters(state)
  const hero = findPageHero(doc.blocks)
  const heading = categoriesHeading(
    { title: doc.title, intro: hero?.intro ?? null },
    resolveCategoriesFilters(state, data),
  )
  const path = filtered ? CATEGORIES_PATH : categoriesHref(state)

  // A category or topic heading names the view, so the page's own meta title and description give way to the term's.
  // The page document serves every view, so its canonical override is not used.
  const seo = doc.seo && {
    ...doc.seo,
    canonical: null,
    ...(heading.term ? { title: null, description: null } : {}),
  }

  return pageMetadata({
    brand,
    path,
    seo,
    title: heading.title,
    description: heroIntroText(heading.intro),
    noIndex: filtered,
  })
}

export async function ArticleListingRoute({ brand, searchParams }: ArticleListingRouteProps) {
  const state = parseCategoriesState(searchParams)
  const { isEnabled: isDraftMode } = await draftMode()

  if (isDraftMode) {
    return (
      <Suspense fallback={<PreviewLoading />}>
        <DynamicArticleListing brand={brand} state={state} />
      </Suspense>
    )
  }

  return <CachedArticleListing brand={brand} state={state} perspective="published" stega={false} />
}

type ListingProps = { brand: EditorialBrandKey; state: CategoriesState }

async function DynamicArticleListing(props: ListingProps) {
  const { perspective, variant, stega } = await getDynamicFetchOptions()

  return <CachedArticleListing {...props} perspective={perspective} variant={variant} stega={stega} />
}

async function CachedArticleListing({ brand, state, perspective, variant, stega }: ListingProps & DynamicFetchOptions) {
  const options = { perspective, variant, stega }
  const [today, now] = await Promise.all([cachedUkToday(), cachedNow()])
  const [result, ads] = await Promise.all([fetchPageData(brand, today, options), fetchAdUnits(brand, 'other', options)])

  if (!result) {
    notFound()
  }

  const { data, doc } = result
  const filters = resolveCategoriesFilters(state, data)
  const filterParams = {
    brand,
    topicIds: filters.topicIds,
    regionIds: filters.regionIds,
    categoryId: filters.categoryId,
  }

  // Page 1 always exists. A later page checks the filter set's total first: one cached entry per filter set, whatever
  // the page number, instead of one list query per page number tried.
  if (filters.state.page > 1) {
    const total = await readTotal(filterParams, options)

    if (filters.state.page > pageCount(total)) {
      notFound()
    }
  }

  const { start, end } = pageRange(filters.state.page)
  const list = await readList(filters.state.sort, { ...filterParams, start, end }, options)

  if (filters.state.page > pageCount(list.total)) {
    notFound()
  }

  // The articles this page lists, and the heading block's trail (Home / page, or Home / page / category or topic).
  const context = { brand, data, filters, list }
  const hero = findPageHero(doc.blocks)
  const jsonLd = jsonLdGraph([
    itemList(brand, articleListingHrefs(context)),
    hero && breadcrumbList(brand, toCategoriesHeading(hero, context).breadcrumb, absoluteUrl(brand, categoriesHref(filters.state))),
  ])

  return (
    <main>
      <JsonLd data={jsonLd} />
      <PageBlocks
        blocks={doc.blocks}
        brand={brand}
        today={today}
        now={now}
        ads={ads}
        options={options}
        sidebar="rail"
        articles={context}
      />
    </main>
  )
}
