import type { Metadata } from 'next'
import { draftMode } from 'next/headers'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { categoriesPageDocumentId, researchPageDocumentId, type EditorialBrandKey } from '@/brands'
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
  RESEARCH_PATH,
  type CategoriesState,
  type RawSearchParams,
} from '@/lib/categories'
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
import {
  ARTICLE_LISTING_RESEARCH_ONLY_QUERY,
  CATEGORIES_LATEST_QUERY,
  CATEGORIES_OLDEST_QUERY,
  CATEGORIES_PAGE_QUERY,
  CATEGORIES_TOTAL_QUERY,
} from './queries'
import { pageMetadata } from './seo'

/*
 * The articles list pages of an editorial brand, filtered and paged by the URL (src/lib/categories.ts), rendered by
 * their two routes: /categories (`page-categories-{brand}`) and /research (`page-research-{brand}`). Each takes
 * precedence over [slug] for its page document. The page document is built from blocks (src/sanity/categories-view.ts):
 * a Two columns block in the article page's layout (`sidebar="rail"`: Top banner, page heading, articles list, related
 * topics; Side banner, Most read, which loads its own list). The loader resolves the URL state and the list and hands
 * them to the blocks as `articles`.
 *
 * The page's Articles list block decides whether the list holds research articles only (`researchOnly`): the list
 * query and the filter options then count research posts only. Without its page document a route is a 404.
 *
 * The queries stay cached per filter combination by cachedSanity; slugs are resolved to known ids first, so a made-up
 * slug adds no cache entry, and the ids are sorted, so reordering them adds none either. A page past the end is a 404
 * decided by the filter set's cached total, so a made-up page number adds no list query. ClearView has no list: the
 * routes answer 404 there before calling in.
 */

export type ArticleListingPage = 'categories' | 'research'

export type ArticleListingRouteProps = {
  brand: EditorialBrandKey
  page: ArticleListingPage
  searchParams: RawSearchParams
}

const PAGES: Record<ArticleListingPage, { id: (brand: EditorialBrandKey) => string; path: string }> = {
  categories: { id: categoriesPageDocumentId, path: CATEGORIES_PATH },
  research: { id: researchPageDocumentId, path: RESEARCH_PATH },
}

const PUBLISHED: DynamicFetchOptions = { perspective: 'published', stega: false }

/**
 * The page document and its filter options. Null when the page does not exist on the brand. `$today` is for the
 * blocks' fills (BLOCKS_PROJECTION); the list blocks themselves do not use it.
 */
async function fetchPageData(brand: EditorialBrandKey, page: ArticleListingPage, today: string, options: DynamicFetchOptions) {
  const id = PAGES[page].id(brand)
  const { data: researchOnly } = await cachedSanity({
    query: ARTICLE_LISTING_RESEARCH_ONLY_QUERY,
    params: { brand, id },
    ...options,
  })

  // No page document on this brand: no options to fetch.
  if (researchOnly === null) {
    return null
  }

  const { data } = await cachedSanity({
    query: CATEGORIES_PAGE_QUERY,
    params: { brand, id, today, researchOnly },
    ...options,
  })

  return data.page ? { data, doc: data.page, researchOnly } : null
}

/**
 * Filtered or re-sorted lists are noindex and point at the base list; plain pages 2 and up are their own canonical.
 * The title is the heading category's or topic's, else the document title; the description the heading's intro (the
 * term's description, else the page heading block's intro).
 */
export async function articleListingMetadata({ brand, page, searchParams }: ArticleListingRouteProps): Promise<Metadata> {
  const state = parseCategoriesState(searchParams, PAGES[page].path)
  const result = await fetchPageData(brand, page, await cachedUkToday(), PUBLISHED)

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
  const path = filtered ? state.basePath : categoriesHref(state)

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

export async function ArticleListingRoute({ brand, page, searchParams }: ArticleListingRouteProps) {
  const state = parseCategoriesState(searchParams, PAGES[page].path)
  const { isEnabled: isDraftMode } = await draftMode()

  if (isDraftMode) {
    return (
      <Suspense fallback={<PreviewLoading />}>
        <DynamicArticleListing brand={brand} page={page} state={state} />
      </Suspense>
    )
  }

  return <CachedArticleListing brand={brand} page={page} state={state} perspective="published" stega={false} />
}

type ListingProps = { brand: EditorialBrandKey; page: ArticleListingPage; state: CategoriesState }

async function DynamicArticleListing(props: ListingProps) {
  const { perspective, variant, stega } = await getDynamicFetchOptions()

  return <CachedArticleListing {...props} perspective={perspective} variant={variant} stega={stega} />
}

async function CachedArticleListing({ brand, page, state, perspective, variant, stega }: ListingProps & DynamicFetchOptions) {
  const options = { perspective, variant, stega }
  const [today, now] = await Promise.all([cachedUkToday(), cachedNow()])
  const [result, ads] = await Promise.all([fetchPageData(brand, page, today, options), fetchAdUnits(brand, 'other', options)])

  if (!result) {
    notFound()
  }

  const { data, doc, researchOnly } = result
  const filters = resolveCategoriesFilters(state, data)
  const filterParams = {
    brand,
    researchOnly,
    topicIds: filters.topicIds,
    regionIds: filters.regionIds,
    categoryId: filters.categoryId,
  }

  // Page 1 always exists. A later page checks the filter set's total first: one cached entry per filter set, whatever
  // the page number, instead of one list query per page number tried.
  if (filters.state.page > 1) {
    const { data: total } = await cachedSanity({ query: CATEGORIES_TOTAL_QUERY, params: filterParams, ...options })

    if (filters.state.page > pageCount(total)) {
      notFound()
    }
  }

  const { start, end } = pageRange(filters.state.page)
  const { data: list } = await cachedSanity({
    query: filters.state.sort === 'oldest' ? CATEGORIES_OLDEST_QUERY : CATEGORIES_LATEST_QUERY,
    params: { ...filterParams, start, end },
    ...options,
  })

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
