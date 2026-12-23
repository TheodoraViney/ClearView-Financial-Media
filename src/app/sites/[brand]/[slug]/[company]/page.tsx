import type { Metadata } from 'next'
import { draftMode } from 'next/headers'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { PreviewLoading } from '@/components/ui/PreviewLoading'
import { fetchCompanyEngagementSlug } from '@/sanity/company-engagement-slug'
import { getDynamicFetchOptions, type DynamicFetchOptions } from '@/sanity/live'
import { PLACEHOLDER_SLUG } from '@/sanity/static-params'

import { CompanyProfile, companyProfileMetadata } from './company-profile'

/**
 * Any address of two segments that no other route matches lands here (three or more: [...rest]). On ClearView,
 * `/{engagement}/{company}` under the Company Engagement page's current slug is a company profile (company-profile.tsx).
 * Everything else shows the brand's not-found page, with its header and footer; without this route Next serves its
 * bare default 404 outside the brand layout. The 404 is intended, so the route opts out of instant-navigation
 * validation.
 */
export const instant = false

type Params = { brand: string; slug: string; company: string }

// Nothing is prerendered at build: each profile renders on its first visit and its queries stay cached by
// cachedSanity. Cache Components rejects an empty list, hence one throwaway path that the page 404s. Both segments are
// listed, as on the award category route: the parent page's own list does not reach this route, and a list that
// leaves the first segment open makes the empty shell a 200 for any address instead of a blocking render (the 404).
export function generateStaticParams() {
  return [{ slug: PLACEHOLDER_SLUG, company: PLACEHOLDER_SLUG }]
}

const PUBLISHED: DynamicFetchOptions = { perspective: 'published', stega: false }

// A segment arrives percent-encoded when it holds characters outside ASCII. Sanity holds the decoded slug.
function decodeSlug(slug: string): string {
  try {
    return decodeURIComponent(slug)
  } catch {
    return slug
  }
}

/** The company slug when the path can be a profile (ClearView), else null. */
function profileSlug({ brand, company }: Params): string | null {
  const slug = decodeSlug(company)

  return brand === 'clearview' && slug !== PLACEHOLDER_SLUG ? slug : null
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const resolved = await params
  const company = profileSlug(resolved)

  if (!company || resolved.slug !== (await fetchCompanyEngagementSlug(PUBLISHED))) {
    return {}
  }

  return companyProfileMetadata(company, resolved.slug)
}

export default async function TwoSegmentPage({ params }: { params: Promise<Params> }) {
  const resolved = await params
  const company = profileSlug(resolved)

  if (!company) {
    notFound()
  }

  const { isEnabled: isDraftMode } = await draftMode()

  if (isDraftMode) {
    return (
      <Suspense fallback={<PreviewLoading />}>
        <DynamicProfile slug={company} engagementSlug={resolved.slug} />
      </Suspense>
    )
  }

  if (resolved.slug !== (await fetchCompanyEngagementSlug(PUBLISHED))) {
    notFound()
  }

  return <CompanyProfile slug={company} engagementSlug={resolved.slug} {...PUBLISHED} />
}

// In draft mode the first segment is checked against the slug in the preview's perspective.
async function DynamicProfile({ slug, engagementSlug }: { slug: string; engagementSlug: string }) {
  const options = await getDynamicFetchOptions()

  if (engagementSlug !== (await fetchCompanyEngagementSlug(options))) {
    notFound()
  }

  return <CompanyProfile slug={slug} engagementSlug={engagementSlug} {...options} />
}
