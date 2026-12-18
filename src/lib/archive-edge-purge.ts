import { EDITORIAL_BRAND_KEYS, BRANDS, type EditorialBrandKey } from '@/brands'
import { CATEGORIES_PATH } from '@/lib/categories-edge-cache'

/**
 * The editorial brands' Cloudflare zone ids, for purging archive pages from the Cloudflare cache. Zone ids are not
 * secrets. Kept in step with functions/purge-archive-cache.
 */
export const ARCHIVE_ZONE_IDS: Record<EditorialBrandKey, string> = {
  wealthbriefing: '86a415f998ee580062774d8baa3f75e7',
  familywealthreport: '967a39a64beb6301ff45f55cbb05e0e0',
  wealthbriefingasia: '991c216a12522ea368c8a8eeb7116264',
}

/**
 * Request header the proxy sets on a page that Cloudflare may keep (src/proxy.ts: an archive article, ARCHIVE_EDGE_CACHE,
 * or the Categories page, CATEGORIES_EDGE_CACHE): the page's address on its live host. A failed render then purges that address (src/instrumentation.ts). The proxy removes
 * the header from incoming requests.
 */
export const ARCHIVE_EDGE_CACHE_HEADER = 'x-archive-edge-cache'

/** Cloudflare stores the page once the response has ended; the purge waits for that, or it would clear nothing. */
const STORE_DELAY_MS = 5_000
const REQUEST_TIMEOUT_MS = 8_000

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * The editorial brand whose live host an address Cloudflare may keep is on: an archive article, or the Categories page
 * with or without a query. Null for any other address.
 */
export function archivePageBrand(url: string): EditorialBrandKey | null {
  return (
    EDITORIAL_BRAND_KEYS.find((key) => {
      const origin = `https://${BRANDS[key].host}`

      return (
        url.startsWith(`${origin}/archive/`) ||
        url === `${origin}${CATEGORIES_PATH}` ||
        url.startsWith(`${origin}${CATEGORIES_PATH}?`)
      )
    }) ?? null
  )
}

/**
 * Removes one archive or Categories page from the Cloudflare cache: a page whose render failed after the proxy let Cloudflare keep it
 * (the status was already 200). Single-URL purges have their own limit on the Free plan, 800 URLs a second, apart from
 * the 5 a minute that prefix purges share. Never throws: after three failed attempts the page stays until a purge by
 * hand, and the logs name it.
 */
export async function purgeArchivePage(brand: EditorialBrandKey, url: string): Promise<void> {
  const token = process.env.CLOUDFLARE_PURGE_TOKEN

  if (!token) {
    console.warn(`archive: CLOUDFLARE_PURGE_TOKEN is not set, failed page ${url} stays in the Cloudflare cache`)
    return
  }

  // Nothing else expires a cached page, so a refused or failed purge is tried again.
  for (const [attempt, delay] of [STORE_DELAY_MS, 10_000, 30_000].entries()) {
    await sleep(delay)

    try {
      const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${ARCHIVE_ZONE_IDS[brand]}/purge_cache`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: [url] }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
      const result = (await response.json().catch(() => null)) as { success?: boolean } | null

      if (result?.success === true) {
        console.warn(`archive: failed page ${url} purged from the Cloudflare cache`)
        return
      }

      console.error(`archive: purge of failed page ${url} refused (attempt ${attempt + 1}): HTTP ${response.status} ${JSON.stringify(result)}`)
    } catch (error) {
      console.error(`archive: purge of failed page ${url} failed (attempt ${attempt + 1})`, error)
    }
  }
}
