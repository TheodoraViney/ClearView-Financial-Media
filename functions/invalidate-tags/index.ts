import { syncTagInvalidateEventHandler } from '@sanity/functions'

/**
 * Sanity Function (sync-tag-invalidate), deployed with sanity.blueprint.ts. Sanity calls it each time published content
 * in the production dataset changes and is ready for querying, with the sync tags of that change. It hands them to the
 * site's /api/revalidate-tags, which expires the cache entries that carry them, so a publish reaches the site even when
 * no reader has a tab open.
 *
 * Function environment variables (`sanity functions env add invalidate-tags NAME VALUE`, never in the blueprint):
 * - REVALIDATE_URL: the route on a live host, e.g. https://www.wealthbriefing.com/api/revalidate-tags
 * - SANITY_REVALIDATE_SECRET: the same value as in Vercel
 */

const ATTEMPTS = 3
const RETRY_DELAYS_MS = [1_000, 4_000]
const REQUEST_TIMEOUT_MS = 8_000

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function postTags(url: string, secret: string, tags: string[]): Promise<void> {
  let lastError: unknown

  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tags }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })

      if (response.ok) {
        console.log(`revalidated ${tags.length} tags (attempt ${attempt}): ${tags.join(', ')}`)
        return
      }

      lastError = new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`)

      // A refused secret or a rejected body does not get better on a retry.
      if (response.status === 400 || response.status === 401) break
    } catch (error) {
      lastError = error
    }

    if (attempt < ATTEMPTS) await sleep(RETRY_DELAYS_MS[attempt - 1])
  }

  throw lastError
}

export const handler = syncTagInvalidateEventHandler(async ({ event, done }) => {
  const tags = event.data.syncTags
  const url = process.env.REVALIDATE_URL
  const secret = process.env.SANITY_REVALIDATE_SECRET

  try {
    if (!url || !secret) {
      throw new Error('REVALIDATE_URL or SANITY_REVALIDATE_SECRET is not set')
    }

    await postTags(url, secret, tags)
  } catch (error) {
    // Logged, then rethrown so the invocation shows as failed in `sanity functions logs`.
    console.error(`site revalidation failed for ${tags.join(', ')}:`, error instanceof Error ? error.message : error)
    throw error
  } finally {
    // Always tell Sanity the event is handled, so Live clients that wait for this function are never held back.
    try {
      await done(tags)
    } catch (error) {
      console.error('Sanity done callback failed:', error instanceof Error ? error.message : error)
    }
  }
})
