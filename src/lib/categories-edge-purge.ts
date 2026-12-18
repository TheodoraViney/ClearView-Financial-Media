import { revalidateTag } from 'next/cache'

import { BRANDS, isEditorialBrandKey, type EditorialBrandKey } from '@/brands'
import { ARCHIVE_ZONE_IDS } from '@/lib/archive-edge-purge'
import { CATEGORIES_PATH, categoriesListTag } from '@/lib/categories-edge-cache'

/**
 * Shows a post change on its brands' Categories pages, which Cloudflare keeps for an hour (src/proxy.ts,
 * CATEGORIES_EDGE_CACHE). Called by POST /api/purge-categories, the Sanity webhook on posts.
 *
 * Two steps per brand, in this order:
 * 1. expire the brand's list tag at once (`{ expire: 0 }`), so the next render reads Sanity again. The sync tags alone
 *    expire as `max`: the next render of each filtered view would get the old list once, and Cloudflare would keep it;
 * 2. purge `www.{host}/categories` from Cloudflare by prefix, which covers every query string.
 *
 * Both run twice: at once, and again after SECOND_ROUND_MS, because the Sanity API CDN the site reads from can lag
 * behind the publish that fired the webhook, and a render in that window would put the old list back.
 */

/** After the first round. Kept short: the function instance is billed for memory while it waits. */
export const SECOND_ROUND_MS = 60_000
const REQUEST_TIMEOUT_MS = 8_000

/**
 * Prefix purges on the Free plan share 5 a minute (burst 25) across the account, with the archive purge
 * (functions/purge-archive-cache). So one instance starts at most one pair of rounds per brand per window: a second
 * post change inside it is covered by the second round of the first. Per instance only; other instances count apart.
 */
const pending = new Map<EditorialBrandKey, number>()

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** The editorial brand keys among a webhook payload's `brands`, `before` and `after`, each once. */
export function editorialBrandsOf(...values: unknown[]): EditorialBrandKey[] {
  const keys = values
    .flatMap((value) => (Array.isArray(value) ? value : []))
    .filter((value): value is EditorialBrandKey => typeof value === 'string' && isEditorialBrandKey(value))

  return [...new Set(keys)]
}

/** Step 1, for every brand. Synchronous, so the route can run it before it answers. */
export function expireCategoriesLists(brands: readonly EditorialBrandKey[]): void {
  for (const brand of brands) {
    revalidateTag(categoriesListTag(brand), { expire: 0 })
  }
}

/** Step 2 for one brand. Throws when Cloudflare refuses: HTTP 200 with `success: false` is a refusal too. */
async function purgePrefix(brand: EditorialBrandKey, token: string): Promise<void> {
  const prefix = `${BRANDS[brand].host}${CATEGORIES_PATH}`
  const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${ARCHIVE_ZONE_IDS[brand]}/purge_cache`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefixes: [prefix] }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  const result = (await response.json().catch(() => null)) as { success?: boolean } | null

  if (result?.success !== true) {
    throw new Error(`purge of ${prefix} refused: HTTP ${response.status} ${JSON.stringify(result)}`)
  }
}

async function purgeRound(brands: readonly EditorialBrandKey[], token: string, round: string): Promise<void> {
  await Promise.all(
    brands.map(async (brand) => {
      try {
        await purgePrefix(brand, token)
        console.log(`[purge-categories] ${brand}: purged (${round})`)
      } catch (error) {
        // Not retried: the page expires by itself within the hour.
        console.error(`[purge-categories] ${brand} (${round})`, error instanceof Error ? error.message : error)
      }
    }),
  )
}

/**
 * Both rounds for the brands that have none under way on this instance. Meant for `after()`: it takes
 * SECOND_ROUND_MS. Never throws. The caller has already run step 1 of the first round.
 */
export async function purgeCategoriesPages(brands: readonly EditorialBrandKey[]): Promise<void> {
  const token = process.env.CLOUDFLARE_PURGE_TOKEN

  if (!token) {
    console.warn('[purge-categories] CLOUDFLARE_PURGE_TOKEN is not set, Cloudflare keeps the pages for up to an hour')
    return
  }

  const now = Date.now()
  const started = brands.filter((brand) => now - (pending.get(brand) ?? 0) >= SECOND_ROUND_MS)

  if (started.length === 0) {
    return
  }

  for (const brand of started) pending.set(brand, now)

  await purgeRound(started, token, 'first')
  await sleep(SECOND_ROUND_MS)

  try {
    expireCategoriesLists(started)
  } catch (error) {
    console.error('[purge-categories] second expiry of the list tags failed', error)
  }

  await purgeRound(started, token, 'second')
}
