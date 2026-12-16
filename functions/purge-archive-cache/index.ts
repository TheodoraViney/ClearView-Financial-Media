import { documentEventHandler } from '@sanity/functions'

/**
 * Sanity Function (document, on publish), deployed with sanity.blueprint.ts. Cloudflare keeps archive article pages
 * for up to seven days (src/proxy.ts, ARCHIVE_EDGE_CACHE), header and footer included. When an editorial brand's
 * header, footer or brand settings are published, this clears that brand's `/archive/` pages from Cloudflare, so the
 * archive shows the change on the next view instead of within the week.
 *
 * Function environment variable (`sanity functions env add purge-archive-cache NAME VALUE`, never in the blueprint):
 * - CLOUDFLARE_PURGE_TOKEN: an API token with Zone → Cache Purge on the three editorial zones.
 */

/** The editorial brands' Cloudflare zones and hosts. ClearView Publishing has no archive. Zone ids are not secrets. */
const ARCHIVE_ZONES: Record<string, { zoneId: string; host: string }> = {
  wealthbriefing: { zoneId: '86a415f998ee580062774d8baa3f75e7', host: 'www.wealthbriefing.com' },
  familywealthreport: { zoneId: '967a39a64beb6301ff45f55cbb05e0e0', host: 'www.familywealthreport.com' },
  wealthbriefingasia: { zoneId: '991c216a12522ea368c8a8eeb7116264', host: 'www.wealthbriefingasia.com' },
}

const REQUEST_TIMEOUT_MS = 8_000

/** `header-wealthbriefing`, `footer-…`, `brand-…` (src/brands.ts) → the brand key, or null for any other document. */
function brandOfDocument(id: string): string | null {
  const key = /^(?:header|footer|brand)-(.+)$/.exec(id)?.[1]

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
  const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${zoneId}/purge_cache`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefixes: [prefix] }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })

  if (!response.ok) {
    // Thrown, so the invocation shows as failed in `sanity functions logs`; the pages then refresh within the TTL.
    throw new Error(`purge of ${prefix} failed: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`)
  }

  console.log(`purge-archive-cache: purged ${prefix} after ${event.data._id} was published`)
})
