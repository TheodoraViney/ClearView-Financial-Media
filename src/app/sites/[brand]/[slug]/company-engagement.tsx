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
import { INSTANCE_MEMO_TTL_MS, instanceMemo } from '@/lib/instance-memo'
import { jsonLdGraph } from '@/lib/json-ld'
import { fetchAdUnits } from '@/sanity/brand-title'
import { loadCompanyEngagement } from '@/sanity/company-engagement-cache'
import { companyDirectoryHrefs, toCompanyEngagementContext } from '@/sanity/company-engagement-view'
import { absoluteUrl, blocksBreadcrumb, breadcrumbList, itemList } from '@/sanity/json-ld'
import { cachedNow, cachedSanity, cachedUkToday, type DynamicFetchOptions } from '@/sanity/live'
import { COMPANY_ENGAGEMENT_PAGE_QUERY } from '@/sanity/queries'
import { pageMetadata } from '@/sanity/seo'

// The Company Engagement page, Industry Engagement, on ClearView Publishing, rendered by the page route ([slug]) when
// the slug is the page's current one (fetchCompanyEngagementSlug): the `page` document
// COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID, built from blocks like any page (page heading, search and filters, company
// directory, winners and awards sponsors, forum and summit partners, sponsored content). It loads the view of the URL
// state (loadCompanyEngagement: the open page of each list) and hands it to the blocks (`companies`).
//
// Blocking, like the shared listings: the lists depend on searchParams, so nothing of it prerenders. The page document
// is cached by cachedSanity, with an instance's own copy in front of the published one; published views are cached per
// query (src/sanity/company-engagement-cache.ts), so a request reads neither the companies nor the records that name
// them.

const PUBLISHED: DynamicFetchOptions = { perspective: 'published', stega: false }

const isPublished = (options: DynamicFetchOptions) =>
  options.perspective === 'published' && !options.stega && options.variant === undefined

async function readPage(today: string, options: DynamicFetchOptions) {
  const { data } = await cachedSanity({
    query: COMPANY_ENGAGEMENT_PAGE_QUERY,
    params: { id: COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID, brand: 'clearview', today },
    ...options,
  })

  return data
}

// The page renders per request and is never stored, so an instance may keep its own short copy of the published page
// document (src/lib/instance-memo.ts), as it does of the lists: metadata and page otherwise each read it on every
// request. A publish shows up to an hour later. Key: today, the query's only parameter that changes (the brand is
// always ClearView).
const publishedPage = instanceMemo((today: string) => readPage(today, PUBLISHED), {
  ttlMs: INSTANCE_MEMO_TTL_MS,
  maxEntries: 10,
})

function fetchPage(slug: string, params: RawSearchParams, today: string, options: DynamicFetchOptions) {
  return Promise.all([
    isPublished(options) ? publishedPage(today) : readPage(today, options),
    loadCompanyEngagement(slug, params, options),
  ])
}

// A page of one unfiltered list is indexable and its own canonical; a searched or filtered view, or one with two or
// more lists off their first page, is noindex (companyEngagementCanonical).
export async function companyEngagementMetadata(slug: string, searchParams: RawSearchParams): Promise<Metadata> {
  const [page, result] = await fetchPage(slug, searchParams, await cachedUkToday(), PUBLISHED)

  if (!page) {
    return {}
  }

  const canonical = result ? companyEngagementCanonical(result.state) : null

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
  const [page, result] = await fetchPage(slug, params, today, options)

  // The page document is required: no copy defaults in code.
  if (!page) {
    notFound()
  }

  // A page past the end of any list is a 404.
  if (!result) {
    notFound()
  }

  const context = toCompanyEngagementContext({ ...result, blocks: page.blocks })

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
