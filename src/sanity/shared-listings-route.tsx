import type { Metadata } from 'next'
import { draftMode } from 'next/headers'
import { notFound } from 'next/navigation'
import { cache, Suspense } from 'react'

import { PreviewLoading } from '@/components/ui/PreviewLoading'
import { AWARDS_PROGRAMME_PAGE_ID } from '@/brands'
import { PageBlocks } from '@/components/blocks/PageBlocks'
import { CurrentNavSection, type NavSection } from '@/components/sections/header/nav-section.client'
import { JsonLd } from '@/components/ui/JsonLd'
import { jsonLdGraph } from '@/lib/json-ld'
import {
  listingCanonical,
  SHARED_LISTINGS_PAGE_DOCUMENT_ID,
  SHARED_LISTINGS_TAB_PATHS,
  type RawSearchParams,
  type SharedListingsTab,
} from '@/lib/shared-listings'

import { fetchAdUnits } from './brand-title'
import { absoluteUrl, blocksBreadcrumb, breadcrumbList, itemList } from './json-ld'
import { cachedNow, cachedSanity, cachedUkToday, getDynamicFetchOptions, type DynamicFetchOptions } from './live'
import { SHARED_LISTINGS_PAGE_QUERY } from './queries'
import { pageMetadata } from './seo'
import { isCompletePage, sharedListingsPageHrefs, sharedListingsState } from './shared-listings-view'

/*
 * The shared listings page, rendered by its two routes: /events-category/{awards,summits,briefings,webinar} and
 * /resource-categories/research. It is the `page` document SHARED_LISTINGS_PAGE_DOCUMENT_ID, built from blocks like any
 * page (a Two columns block with the page heading beside the Side banner, then the record listing full width); each route resolves
 * its tab and passes its own path, which the record listing block reads through `listing`. Served on ClearView only:
 * the routes answer 404 on every other host before calling in.
 */

/** Which tab a route opens, and its own path: the filter form's action and the base of its page links. */
export type SharedListingsRouteProps = { tab: SharedListingsTab; path: string; searchParams: RawSearchParams }

const PUBLISHED: DynamicFetchOptions = { perspective: 'published', stega: false }

/** The header section of each tab (current nav item, first search suggestions group). */
const TAB_SECTIONS: Record<SharedListingsTab, NavSection> = { awards: 'awards', events: 'events', research: 'research' }

function fetchPage(tab: SharedListingsTab, today: string, options: DynamicFetchOptions) {
  return cachedSanity({
    query: SHARED_LISTINGS_PAGE_QUERY,
    params: { id: SHARED_LISTINGS_PAGE_DOCUMENT_ID, brand: 'clearview', statusesId: AWARDS_PROGRAMME_PAGE_ID, tab, today },
    ...options,
  })
}

/**
 * The canonical sits under the tab's own path: /events-category/briefings and /events-category/webinar show the same
 * Events list as /events-category/summits, so they point there. Pages of the unfiltered list are indexable, filtered
 * views are noindex (listingCanonical). The page document serves every tab, so its canonical override is not used.
 */
export function sharedListingsMetadata(props: SharedListingsRouteProps): Promise<Metadata> {
  return listingMetadataOnce(props.tab, JSON.stringify(props.searchParams))
}

// One promise per request for the route's metadata, shared by generateMetadata and the page: the page awaits it outside
// any Suspense boundary, so the streamed metadata is complete before the shell and React hoists it into <head>.
const listingMetadataOnce = cache((tab: SharedListingsTab, searchParams: string) =>
  resolveListingMetadata({ tab, searchParams: JSON.parse(searchParams) as RawSearchParams }),
)

async function resolveListingMetadata({ tab, searchParams }: Pick<SharedListingsRouteProps, 'tab' | 'searchParams'>): Promise<Metadata> {
  const today = await cachedUkToday()
  const { data } = await fetchPage(tab, today, PUBLISHED)

  if (!isCompletePage(data)) {
    return {}
  }

  const state = sharedListingsState({ tab, params: searchParams, today, data })
  const canonical = state
    ? listingCanonical(SHARED_LISTINGS_TAB_PATHS[tab], state)
    : { path: SHARED_LISTINGS_TAB_PATHS[tab], indexable: false }

  // The tab's own SEO; without it the tab's label is the title, never the page's shared one.
  const seo = data.page.tabSeo ?? (data.page.seo && { ...data.page.seo, title: null, description: null })

  return pageMetadata({
    brand: 'clearview',
    path: canonical.path,
    seo: seo && { ...seo, canonical: null },
    title: data.page.tabLabel || data.page.title,
    noIndex: !canonical.indexable,
  })
}

export async function SharedListingsRoute(props: SharedListingsRouteProps) {
  const { isEnabled: isDraftMode } = await draftMode()

  if (isDraftMode) {
    return (
      <Suspense fallback={<PreviewLoading />}>
        <DynamicSharedListings {...props} />
      </Suspense>
    )
  }

  await sharedListingsMetadata(props)

  return <CachedSharedListings {...props} perspective="published" stega={false} />
}

async function DynamicSharedListings(props: SharedListingsRouteProps) {
  const { perspective, variant, stega } = await getDynamicFetchOptions()

  return <CachedSharedListings {...props} perspective={perspective} variant={variant} stega={stega} />
}

async function CachedSharedListings({
  tab,
  path,
  searchParams,
  perspective,
  variant,
  stega,
}: SharedListingsRouteProps & DynamicFetchOptions) {
  const options = { perspective, variant, stega }
  const [today, now, ads] = await Promise.all([cachedUkToday(), cachedNow(), fetchAdUnits('clearview', 'other', options)])
  const { data } = await fetchPage(tab, today, options)

  // The page document and the awards status labels are required: no copy defaults in code.
  if (!isCompletePage(data)) {
    notFound()
  }

  // A page past the end of the open tab's list is a 404.
  if (!sharedListingsState({ tab, params: searchParams, today, data })) {
    notFound()
  }

  // The records this page lists, and the heading block's trail ending at the route's own path.
  const trail = blocksBreadcrumb(data.page.blocks)
  const jsonLd = jsonLdGraph([
    itemList('clearview', sharedListingsPageHrefs({ tab, params: searchParams, today, data })),
    trail && breadcrumbList('clearview', trail, absoluteUrl('clearview', path)),
  ])

  return (
    <main>
      <JsonLd data={jsonLd} />
      <CurrentNavSection section={TAB_SECTIONS[tab]} />
      <PageBlocks
        blocks={data.page.blocks}
        brand="clearview"
        today={today}
        now={now}
        ads={ads}
        options={options}
        listing={{ tab, path, params: searchParams, today, data }}
        sidebar="listing"
      />
    </main>
  )
}
