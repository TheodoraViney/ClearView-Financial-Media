import type { Metadata } from 'next'
import { stegaClean } from 'next-sanity'
import { notFound } from 'next/navigation'

import { PARTNER_PROFILE_PAGE_ID } from '@/brands'
import { PartnerProfilePage } from '@/components/sections/partner-profile/PartnerProfilePage'
import { JsonLd } from '@/components/ui/JsonLd'
import { jsonLdGraph } from '@/lib/json-ld'
import { fetchAdUnits } from '@/sanity/brand-title'
import { breadcrumbList } from '@/sanity/json-ld'
import { cachedSanity, cachedSanityTypeWide, type DynamicFetchOptions } from '@/sanity/live'
import {
  partnerProfileDescription,
  partnerProfilePath,
  toPartnerProfileView,
} from '@/sanity/partner-profile-view'
import {
  COMPANY_PROFILE_IDS_QUERY,
  PARTNER_PROFILE_ACTIVITY_QUERY,
  PARTNER_PROFILE_PAGE_QUERY,
  PARTNER_PROFILE_QUERY,
} from '@/sanity/queries'
import { canonicalUrl, pageMetadata } from '@/sanity/seo'

// A partner profile at /{engagement}/{slug} under the Company Engagement page's current slug (companyHref), rendered by
// the two-segment route ([slug]/[company]) on ClearView, for a company that an awards edition, an event or a post names
// (COMPANY_HAS_PROFILE); any other company and an unknown slug answer 404.

const PUBLISHED: DynamicFetchOptions = { perspective: 'published', stega: false }

// The company with this slug that has a profile, else null. The profile check is one type-wide list for every
// company (hourly when published), so the company's own entry carries per-document tags only.
async function fetchCompany(slug: string, options: DynamicFetchOptions) {
  const [{ data: companies }, { data: ids }] = await Promise.all([
    cachedSanity({ query: PARTNER_PROFILE_QUERY, params: { slug }, ...options }),
    cachedSanityTypeWide({ query: COMPANY_PROFILE_IDS_QUERY, ...options }),
  ])
  const withProfile = new Set(ids.map((id) => stegaClean(id)))

  return companies.find((company) => withProfile.has(stegaClean(company._id))) ?? null
}

/** `slug` is the company's, `engagementSlug` the Company Engagement page's. */
export async function companyProfileMetadata(slug: string, engagementSlug: string): Promise<Metadata> {
  const data = await fetchCompany(slug, PUBLISHED)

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
  const [company, { data: copy }, ads] = await Promise.all([
    fetchCompany(slug, options),
    cachedSanity({ query: PARTNER_PROFILE_PAGE_QUERY, params: { id: PARTNER_PROFILE_PAGE_ID }, ...options }),
    fetchAdUnits('clearview', 'other', options),
  ])

  // The labels document is required, like the research report page's: no copy defaults in code.
  if (!company || !copy) {
    notFound()
  }

  // Sponsorships and wins: filters over every edition and event, so a separate entry, hourly when published.
  const { data: activity } = await cachedSanityTypeWide({
    query: PARTNER_PROFILE_ACTIVITY_QUERY,
    params: { id: stegaClean(company._id) },
    ...options,
  })
  const view = toPartnerProfileView({ company, activity, copy, ads })
  const url = canonicalUrl({ brand: 'clearview', path: partnerProfilePath(company, engagementSlug), seo: company.seo })

  return (
    <>
      {url && <JsonLd data={jsonLdGraph([breadcrumbList('clearview', view.breadcrumb, url)])} />}
      <PartnerProfilePage view={view} />
    </>
  )
}
