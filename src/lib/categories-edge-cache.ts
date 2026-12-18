/** The Categories page (the articles list) of an editorial brand. */
export const CATEGORIES_PATH = '/categories'

/** The list's own URL parameters (parseCategoriesState in src/lib/categories.ts). */
const CATEGORIES_PARAMS = new Set(['topic', 'region', 'category', 'sort', 'page'])

/** Whether a query holds nothing but the list's own parameters, so Cloudflare may keep the page (src/proxy.ts). */
export function isCategoriesQuery(params: URLSearchParams): boolean {
  for (const key of params.keys()) {
    if (!CATEGORIES_PARAMS.has(key)) {
      return false
    }
  }

  return true
}

/**
 * The cache tag on a brand's list and total reads (src/sanity/article-listing-route.tsx), next to their Sanity sync
 * tags. A post change expires it at once (src/lib/categories-edge-purge.ts): sync tags expire as `max`, where the next
 * render still gets the old list once, and Cloudflare would keep that render for an hour.
 */
export const categoriesListTag = (brand: string) => `categories-list:${brand}`
