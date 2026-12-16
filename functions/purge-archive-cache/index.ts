import { documentEventHandler } from '@sanity/functions'

/**
 * Sanity Function (document, on publish), deployed with sanity.blueprint.ts. Cloudflare keeps archive article pages
 * until a purge (src/proxy.ts, ARCHIVE_EDGE_CACHE), header and footer included. When an editorial brand's header or
 * footer document is published, this clears that brand's `/archive/` pages from Cloudflare, so the archive shows the
 * change on the next view.
 *
 * Not at once: the site reads the header and footer through its own cache, which expires only once the sync-tag
 * function (functions/invalidate-tags) has run, and the Sanity CDN follows a publish with a delay of its own. A page
 * rendered in that window carries the old header, and crawlers would put it straight back into Cloudflare. So the
 * purge runs twice, at PURGE_DELAYS_MS, the second for a slow invalidation.
 *
 * Function environment variable (`sanity functions env add purge-archive-cache NAME VALUE`, never in the blueprint):
 * - CLOUDFLARE_PURGE_TOKEN: an API token with Zone → Cache Purge on the three editorial zones.
 */

/**
 * The editorial brands' Cloudflare zones and hosts. ClearView Publishing has no archive. Zone ids are not secrets. Kept in
 * step with src/lib/archive-edge-purge.ts and .github/workflows/purge-archive-cache.yml.
 */
const ARCHIVE_ZONES: Record<string, { zoneId: string; host: string }> = {
  wealthbriefing: { zoneId: '86a415f998ee580062774d8baa3f75e7', host: 'www.wealthbriefing.com' },
  familywealthreport: { zoneId: '967a39a64beb6301ff45f55cbb05e0e0', host: 'www.familywealthreport.com' },
  wealthbriefingasia: { zoneId: '991c216a12522ea368c8a8eeb7116264', host: 'www.wealthbriefingasia.com' },
}

const REQUEST_TIMEOUT_MS = 8_000
/** After the publish. The blueprint's timeout covers the last delay plus the request. */
const PURGE_DELAYS_MS = [60_000, 180_000]

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** One prefix purge. Cloudflare answers HTTP 200 with `success: false` for a request it partly refused. */
async function purgePrefix(zoneId: string, prefix: string, token: string): Promise<void> {
  const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${zoneId}/purge_cache`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefixes: [prefix] }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  const text = await response.text()
  let success = false

  try {
    success = (JSON.parse(text) as { success?: unknown }).success === true
  } catch {
    // Not JSON: reported below.
  }

  if (!response.ok || !success) {
    // Thrown, so the invocation shows as failed in `sanity functions logs`: then purge by hand.
    throw new Error(`purge of ${prefix} failed: HTTP ${response.status} ${text.slice(0, 200)}`)
  }
}

/** `header-wealthbriefing`, `footer-…` (src/brands.ts) → the brand key, or null for any other document. */
function brandOfDocument(id: string): string | null {
  const key = /^(?:header|footer)-(.+)$/.exec(id)?.[1]

  return key && key in ARCHIVE_ZONES ? key : null
}

export const handler = documentEventHandler<{ _id: string }>(async ({ event }) => {
  const brand = brandOfDocument(event.data._id)

  if (!brand) {
    console.log(`purge-archive-cache: ${event.data._id} has no archive, nothing to purge`)
    return
  }

  const token = process.env.CLOUDFLARE_PURGE_TOKEN

  if (!token) {
    throw new Error('CLOUDFLARE_PURGE_TOKEN is not set')
  }

  const { zoneId, host } = ARCHIVE_ZONES[brand]
  const prefix = `${host}/archive/`
  let waited = 0
  let lastError: unknown

  // A failed first purge does not stop the second; the invocation still fails at the end, so the logs show it.
  for (const delay of PURGE_DELAYS_MS) {
    await sleep(delay - waited)
    waited = delay

    try {
      await purgePrefix(zoneId, prefix, token)
      console.log(`purge-archive-cache: purged ${prefix} ${delay / 1000} s after ${event.data._id} was published`)
    } catch (error) {
      console.error(error)
      lastError = error
    }
  }

  if (lastError) {
    throw lastError
  }
})
