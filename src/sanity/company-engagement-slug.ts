import { stegaClean } from 'next-sanity'

import { COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID } from '@/lib/company-engagement'

import { cachedSanity, type DynamicFetchOptions } from './live'
import { COMPANY_ENGAGEMENT_SLUG_QUERY } from './queries'

/**
 * The Company Engagement page's current slug in the request's perspective, or null while the page has none (unpublished
 * in that perspective). The page is served at `/{slug}/` and company profiles at `/{slug}/{company}/`.
 *
 * One tiny query through cachedSanity, the app's content cache boundary: the result is tagged with the page document,
 * so publishing a new slug expires it and every cached page that read it. Queries that already build company links
 * join the slug instead (COMPANY_ENGAGEMENT_SLUG in src/sanity/fragments.ts).
 */
export async function fetchCompanyEngagementSlug(options: DynamicFetchOptions): Promise<string | null> {
  const { data } = await cachedSanity({
    query: COMPANY_ENGAGEMENT_SLUG_QUERY,
    params: { id: COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID },
    ...options,
    stega: false,
  })

  return stegaClean(data)?.trim() || null
}
