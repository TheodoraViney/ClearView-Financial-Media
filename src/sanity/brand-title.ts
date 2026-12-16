import { stegaClean } from 'next-sanity'
import { cache } from 'react'

import {
  BRANDS,
  brandDocumentId,
  footerDocumentId,
  headerDocumentId,
  subscribeModalDocumentId,
  type BrandKey,
} from '@/brands'
import { toAdUnits, type AdPageType, type AdUnits } from '@/lib/gam'

import { cachedSanity, type DynamicFetchOptions } from './live'
import { SHELL_QUERY } from './queries'

/**
 * A brand's visitor-facing name: the title from its Brand settings, so a rename in Sanity reaches the site, else the
 * code constant in src/brands.ts. The Sanity value is returned as is, stega included, so visible text stays
 * click-to-edit; clean it where it goes into metadata or attributes.
 */
export function brandTitle(key: BrandKey, title: string | null | undefined): string {
  return title && stegaClean(title).trim() ? title : BRANDS[key].title
}

/** The `brandTitles` a projection returns next to a post's brands: one `{ key, title }` per Brand settings document. */
export type BrandTitles = { key: string | null; title: string | null }[] | null | undefined

/** The title of `key` from a `brandTitles` projection, else the code constant. Keys are cleaned before matching. */
export function brandTitleIn(titles: BrandTitles, key: BrandKey): string {
  return brandTitle(key, titles?.find((item) => stegaClean(item.key) === key)?.title)
}

/**
 * The site shell query (header, footer, Brand settings, subscribe pop-up), through the same `cachedSanity` call as the brand layout,
 * so a page or metadata that also needs the brand title shares the layout's cache entry instead of adding a fetch.
 */
export function fetchShell(brand: BrandKey, { perspective, variant, stega }: DynamicFetchOptions) {
  if (perspective !== 'published' || stega) {
    return fetchDraftShell(brand, JSON.stringify(perspective), variant, stega)
  }

  return fetchShellFrom(brand, { perspective, variant, stega })
}

// Draft mode runs no 'use cache', so the layout and the page's ad units would each read the shell from the uncached
// API. React's request cache makes it one read per render; its key is the arguments, so the perspective (an array for
// a release) is passed as a string.
const fetchDraftShell = cache((brand: BrandKey, perspective: string, variant: string | undefined, stega: boolean) =>
  fetchShellFrom(brand, { perspective: JSON.parse(perspective) as DynamicFetchOptions['perspective'], variant, stega }),
)

function fetchShellFrom(brand: BrandKey, { perspective, variant, stega }: DynamicFetchOptions) {
  return cachedSanity({
    query: SHELL_QUERY,
    params: {
      brand,
      headerId: headerDocumentId(brand),
      footerId: footerDocumentId(brand),
      brandId: brandDocumentId(brand),
      subscribeModalId: subscribeModalDocumentId(brand),
    },
    perspective,
    variant,
    stega,
  })
}

/** The brand title from Brand settings via the shell query, else the code constant. */
export async function fetchBrandTitle(brand: BrandKey, options: DynamicFetchOptions): Promise<string> {
  const { data } = await fetchShell(brand, options)

  return brandTitle(brand, data.brand?.title)
}

/**
 * The brand's ad units for a page type, from Brand settings → Advertising via the shell query (the layout's cache
 * entry). Codes are stega-cleaned: they become part of the ad request path.
 */
export async function fetchAdUnits(brand: BrandKey, page: AdPageType, options: DynamicFetchOptions): Promise<AdUnits> {
  const { data } = await fetchShell(brand, options)

  return toAdUnits(stegaClean(data.brand?.advertising), page)
}
