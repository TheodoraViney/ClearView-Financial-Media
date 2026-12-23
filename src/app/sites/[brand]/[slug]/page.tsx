import type { Metadata } from 'next'
import { draftMode } from 'next/headers'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { PreviewLoading } from '@/components/ui/PreviewLoading'
import { isBrandKey, type BrandKey } from '@/brands'
import { PageBlocks } from '@/components/blocks/PageBlocks'
import { JsonLd } from '@/components/ui/JsonLd'
import type { RawSearchParams } from '@/lib/company-engagement'
import { jsonLdGraph } from '@/lib/json-ld'
import { SHARED_LISTINGS_PAGE_SLUG } from '@/lib/shared-listings'
import { fetchAdUnits } from '@/sanity/brand-title'
import { fetchCompanyEngagementSlug } from '@/sanity/company-engagement-slug'
import { blocksBreadcrumb, breadcrumbList } from '@/sanity/json-ld'
import {
  cachedNow,
  cachedSanity,
  cachedUkToday,
  getDynamicFetchOptions,
  type DynamicFetchOptions,
} from '@/sanity/live'
import { PAGE_QUERY, PAGE_SLUGS_QUERY } from '@/sanity/queries'
import { canonicalUrl, pageMetadata, SEO_FETCH } from '@/sanity/seo'
import { PLACEHOLDER_SLUG, prerendersContent, withPlaceholder } from '@/sanity/static-params'

import { CompanyEngagement, companyEngagementMetadata } from './company-engagement'

// A brand's page at /{slug}. On ClearView the Company Engagement page is one of them, at its current slug, rendered
// per request (company-engagement.tsx). Unknown slugs are a 404, intended, so the route opts out of instant-navigation
// validation, as the Company Engagement route did.
export const instant = false

type Props = {
  params: Promise<{ brand: string; slug: string }>
  searchParams: Promise<RawSearchParams>
}

const PUBLISHED: DynamicFetchOptions = { perspective: 'published', stega: false }

// Whether the slug is the Company Engagement page's on ClearView, in the given perspective. Every other brand has none.
async function isCompanyEngagement(brand: BrandKey, slug: string, options: DynamicFetchOptions): Promise<boolean> {
  return brand === 'clearview' && slug === (await fetchCompanyEngagementSlug(options))
}

export async function generateStaticParams({
  params,
}: {
  params: { brand: string }
}) {
  const { brand } = params

  // Preview builds render every path on its first visit instead.
  if (!isBrandKey(brand) || !prerendersContent()) {
    return withPlaceholder([])
  }

  const { data } = await cachedSanity({
    query: PAGE_SLUGS_QUERY,
    params: { brand },
    perspective: 'published',
    stega: false,
  })

  return withPlaceholder(
    (data ?? []).flatMap(({ slug }) => (slug ? [{ slug }] : [])),
  )
}

const isServedSlug = (slug: string) => slug !== PLACEHOLDER_SLUG && slug !== SHARED_LISTINGS_PAGE_SLUG

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { brand, slug } = await params

  if (!isBrandKey(brand) || !isServedSlug(slug)) {
    return {}
  }

  if (await isCompanyEngagement(brand, slug, PUBLISHED)) {
    return companyEngagementMetadata(slug, await searchParams)
  }

  const { data } = await cachedSanity({
    query: PAGE_QUERY,
    params: { brand, slug, today: await cachedUkToday() },
    ...SEO_FETCH,
  })

  if (!data) {
    return {}
  }

  return pageMetadata({
    brand,
    path: `/${encodeURIComponent(slug)}`,
    seo: data.seo,
    title: data.title,
    description: data.heroText,
    images: [data.heroImage],
  })
}

export default async function BrandPage({ params, searchParams }: Props) {
  const { brand, slug } = await params

  // The shared listings page is served only at its listing paths (/events-category/…, /resource-categories/research).
  if (!isBrandKey(brand) || !isServedSlug(slug)) {
    notFound()
  }

  const { isEnabled: isDraftMode } = await draftMode()

  if (isDraftMode) {
    return (
      <Suspense fallback={<PreviewLoading />}>
        <DynamicPage brand={brand} slug={slug} searchParams={searchParams} />
      </Suspense>
    )
  }

  // The Company Engagement page reads the query string before anything renders, so a page past the end of a list is a
  // real 404. Every other page stays prerendered.
  if (await isCompanyEngagement(brand, slug, PUBLISHED)) {
    return <CompanyEngagement slug={slug} params={await searchParams} {...PUBLISHED} />
  }

  return (
    <CachedPage
      brand={brand}
      slug={slug}
      perspective="published"
      stega={false}
    />
  )
}

async function DynamicPage({
  brand,
  slug,
  searchParams,
}: {
  brand: BrandKey
  slug: string
  searchParams: Promise<RawSearchParams>
}) {
  const { perspective, variant, stega } = await getDynamicFetchOptions()

  // The slug in the preview's perspective, so an editor sees the page at a new slug before publishing it.
  if (await isCompanyEngagement(brand, slug, { perspective, variant, stega })) {
    return (
      <CompanyEngagement slug={slug} params={await searchParams} perspective={perspective} variant={variant} stega={stega} />
    )
  }

  return (
    <CachedPage
      brand={brand}
      slug={slug}
      perspective={perspective}
      variant={variant}
      stega={stega}
    />
  )
}

async function CachedPage({
  brand,
  slug,
  perspective,
  variant,
  stega,
}: { brand: BrandKey; slug: string } & DynamicFetchOptions) {
  const [today, now, ads] = await Promise.all([
    cachedUkToday(),
    cachedNow(),
    fetchAdUnits(brand, 'other', { perspective, variant, stega }),
  ])
  const { data } = await cachedSanity({
    query: PAGE_QUERY,
    params: { brand, slug, today },
    perspective,
    variant,
    stega,
  })

  if (!data) {
    notFound()
  }

  // A page that opens with a Hero with image, a Contact form, Legal text or Editorial Board has its H1 there, so the
  // template's title would be a second H1.
  const first = data.blocks?.[0]?._type
  const ownsHeading =
    first === 'imageHero' || first === 'contactForm' || first === 'legalText' || first === 'editorialBoardBlock'

  // The trail of the page's heading block, ending at the page's canonical address.
  const trail = blocksBreadcrumb(data.blocks)
  const url = canonicalUrl({ brand, path: `/${encodeURIComponent(slug)}`, seo: data.seo })

  return (
    <main>
      {trail && url && <JsonLd data={jsonLdGraph([breadcrumbList(brand, trail, url)])} />}
      <PageBlocks
        blocks={data.blocks}
        brand={brand}
        today={today}
        now={now}
        ads={ads}
        options={{ perspective, variant, stega }}
        intro={ownsHeading ? undefined : <h1 className="px-6 pt-10 text-3xl font-semibold">{data.title}</h1>}
      />
    </main>
  )
}
