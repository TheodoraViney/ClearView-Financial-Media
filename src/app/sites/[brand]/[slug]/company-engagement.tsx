import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageBlocks } from '@/components/blocks/PageBlocks'
import { TopBanner } from '@/components/sections/company-engagement/TopBanner'
import { JsonLd } from '@/components/ui/JsonLd'
import {
  COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID,
  companyEngagementCanonical,
  companyEngagementPath,
  type RawSearchParams,
} from '@/lib/company-engagement'
import { jsonLdGraph } from '@/lib/json-ld'
import { fetchAdUnits } from '@/sanity/brand-title'
import { companyDirectoryHrefs, toCompanyEngagementContext } from '@/sanity/company-engagement-view'
import { absoluteUrl, blocksBreadcrumb, breadcrumbList, itemList } from '@/sanity/json-ld'
import { cachedNow, cachedSanity, cachedUkToday, type DynamicFetchOptions } from '@/sanity/live'
import { COMPANY_ENGAGEMENT_PAGE_QUERY, COMPANY_ENGAGEMENT_QUERY } from '@/sanity/queries'
import { pageMetadata } from '@/sanity/seo'

// The Company Engagement page, Industry Engagement, on ClearView Publishing, rendered by the page route ([slug]) when
// the slug is the page's current one (fetchCompanyEngagementSlug): the `page` document
// COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID, built from blocks like any page (page heading, search and filters, company
// directory, winners and awards sponsors, forum and summit partners, sponsored content). It fetches the companies and
// the records that name them once and hands them, with the URL, to the blocks (`companies`).
//
// Blocking, like the shared listings: the lists depend on searchParams, so nothing of it prerenders. Both queries stay
// cached by cachedSanity (the records for every visitor, the filters applied to the cached result).

const PUBLISHED: DynamicFetchOptions = { perspective: 'published', stega: false }

function fetchPage(today: string, options: DynamicFetchOptions) {
  return Promise.all([
    cachedSanity({
      query: COMPANY_ENGAGEMENT_PAGE_QUERY,
      params: { id: COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID, brand: 'clearview', today },
      ...options,
    }),
    cachedSanity({ query: COMPANY_ENGAGEMENT_QUERY, params: { brand: 'clearview' }, ...options }),
  ])
}

// The unfiltered pages are indexable and their own canonical; a searched or filtered view is noindex.
export async function companyEngagementMetadata(slug: string, searchParams: RawSearchParams): Promise<Metadata> {
  const [{ data: page }, { data }] = await fetchPage(await cachedUkToday(), PUBLISHED)

  if (!page) {
    return {}
  }

  const context = toCompanyEngagementContext({ data, blocks: page.blocks, params: searchParams, slug })
  const canonical = context ? companyEngagementCanonical(context.state) : null

  return pageMetadata({
    brand: 'clearview',
    path: canonical?.path ?? null,
    seo: page.seo,
    title: page.title,
    noIndex: !canonical?.indexable,
  })
}

export async function CompanyEngagement({
  slug,
  params,
  perspective,
  variant,
  stega,
}: { slug: string; params: RawSearchParams } & DynamicFetchOptions) {
  const options = { perspective, variant, stega }
  const [today, now, ads] = await Promise.all([cachedUkToday(), cachedNow(), fetchAdUnits('clearview', 'other', options)])
  const [{ data: page }, { data }] = await fetchPage(today, options)

  // The page document is required: no copy defaults in code.
  if (!page) {
    notFound()
  }

  const context = toCompanyEngagementContext({ data, blocks: page.blocks, params, slug })

  // A page past the end of any list is a 404.
  if (!context) {
    notFound()
  }

  // The companies the directory lists on this page (when the page has the directory), and the heading block's trail.
  const directory = page.blocks?.some((block) => block._type === 'companyDirectory')
  const trail = blocksBreadcrumb(page.blocks)
  const jsonLd = jsonLdGraph([
    directory ? itemList('clearview', companyDirectoryHrefs(context)) : null,
    trail && breadcrumbList('clearview', trail, absoluteUrl('clearview', companyEngagementPath(slug))),
  ])

  return (
    <main className="mx-auto flex w-full max-w-page flex-col pb-16 md:pb-20">
      <JsonLd data={jsonLd} />
      <PageBlocks
        blocks={page.blocks}
        brand="clearview"
        today={today}
        now={now}
        ads={ads}
        options={options}
        intro={<TopBanner unit={ads.top} />}
        companies={context}
      />
    </main>
  )
}
