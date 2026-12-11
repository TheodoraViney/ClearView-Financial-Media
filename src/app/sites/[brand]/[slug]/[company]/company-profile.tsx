import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PARTNER_PROFILE_PAGE_ID } from '@/brands'
import { PartnerProfilePage } from '@/components/sections/partner-profile/PartnerProfilePage'
import { JsonLd } from '@/components/ui/JsonLd'
import { jsonLdGraph } from '@/lib/json-ld'
import { fetchAdUnits } from '@/sanity/brand-title'
import { breadcrumbList } from '@/sanity/json-ld'
import { cachedSanity, type DynamicFetchOptions } from '@/sanity/live'
import {
  partnerProfileDescription,
  partnerProfilePath,
  toPartnerProfileView,
} from '@/sanity/partner-profile-view'
import { PARTNER_PROFILE_PAGE_QUERY, PARTNER_PROFILE_QUERY } from '@/sanity/queries'
import { canonicalUrl, pageMetadata } from '@/sanity/seo'

// A partner profile at /{engagement}/{slug} under the Company Engagement page's current slug (companyHref), rendered by
// the two-segment route ([slug]/[company]) on ClearView, for a company that an awards edition, an event or a post names
// (COMPANY_HAS_PROFILE); any other company and an unknown slug answer 404.

const PUBLISHED: DynamicFetchOptions = { perspective: 'published', stega: false }

function fetchCompany(slug: string, options: DynamicFetchOptions) {
  return cachedSanity({ query: PARTNER_PROFILE_QUERY, params: { slug }, ...options })
}

/** `slug` is the company's, `engagementSlug` the Company Engagement page's. */
export async function companyProfileMetadata(slug: string, engagementSlug: string): Promise<Metadata> {
  const { data } = await fetchCompany(slug, PUBLISHED)

  if (!data) {
    return {}
  }

  // Most company logos are SVG, which link previews do not show: those fall through to the brand image.
  return pageMetadata({
    brand: 'clearview',
    path: partnerProfilePath(data, engagementSlug),
    seo: data.seo,
    title: data.title,
    description: partnerProfileDescription(data),
    images: [data.profileImage, data.logo],
  })
}

export async function CompanyProfile({
  slug,
  engagementSlug,
  perspective,
  variant,
  stega,
}: { slug: string; engagementSlug: string } & DynamicFetchOptions) {
  const options = { perspective, variant, stega }
  const [{ data: company }, { data: copy }, ads] = await Promise.all([
    fetchCompany(slug, options),
    cachedSanity({ query: PARTNER_PROFILE_PAGE_QUERY, params: { id: PARTNER_PROFILE_PAGE_ID }, ...options }),
    fetchAdUnits('clearview', 'other', options),
  ])

  // The labels document is required, like the research report page's: no copy defaults in code.
  if (!company || !copy) {
    notFound()
  }

  const view = toPartnerProfileView({ company, copy, ads })
  const url = canonicalUrl({ brand: 'clearview', path: partnerProfilePath(company, engagementSlug), seo: company.seo })

  return (
    <>
      {url && <JsonLd data={jsonLdGraph([breadcrumbList('clearview', view.breadcrumb, url)])} />}
      <PartnerProfilePage view={view} />
    </>
  )
}
