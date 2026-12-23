import { client } from './client'
import { loadedExecutiveSummaries } from './redirect-route'

/** `/resource/{report}/{summary}`: the two segments, else null. */
const SUMMARY_PATH = /^\/resource\/([^/]+)\/(?!pdf$)([^/]+)$/

/** How long a live check's answer is kept before the address is asked again. */
const CHECK_TTL_MS = 5 * 60_000

/** At most this many remembered addresses; the oldest go first. */
const CHECKS_MAX = 1_000

const FETCH_TIMEOUT_MS = 3_000

const decode = (value: string): string | null => {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

/** Live checks of addresses the loaded set does not know, by `[slug, summary]`, started at `at`. */
const checks = new Map<string, { at: number; missing: Promise<boolean> }>()

/**
 * Whether an address the loaded set does not know is missing, asked live: a report may have been published since the
 * load. One request per address per CHECK_TTL_MS, shared by concurrent requests; false on a failure, which is not
 * remembered.
 */
function checkLive(slug: string, summary: string): Promise<boolean> {
  const key = JSON.stringify([slug, summary])
  const known = checks.get(key)

  if (known && Date.now() - known.at < CHECK_TTL_MS) {
    return known.missing
  }

  const missing = client
    .fetch<boolean>(
      `count(*[_type == "resource" && slug.current == $slug && coalesce(summarySlug.current, "executive-summary") == $summary]) > 0`,
      { slug, summary },
      { perspective: 'published', stega: false, useCdn: true, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
    )
    .then((found) => !found)
    .catch(() => {
      if (checks.get(key)?.missing === missing) {
        checks.delete(key)
      }

      return false
    })

  checks.delete(key)
  checks.set(key, { at: Date.now(), missing })

  if (checks.size > CHECKS_MAX) {
    checks.delete(checks.keys().next().value!)
  }

  return missing
}

/**
 * Whether the proxy should answer 404 for an Executive Summary URL before rendering. The summary route streams after
 * the layout, where its own 404 would go out as a 200. Summaries exist on ClearView only; there an address is checked
 * in memory against the reports loaded with the CMS redirects (redirect-route.ts, hourly). An address that set does
 * not know is asked live once (checkLive), so a summary published since the load is not a 404. False for any other
 * path, while no set is loaded and on a query failure, so the page decides as before.
 */
export async function isMissingExecutiveSummary(pathname: string, isClearView: boolean): Promise<boolean> {
  const match = SUMMARY_PATH.exec(pathname)

  if (match && !isClearView) {
    return true
  }

  const slug = match ? decode(match[1]) : null
  const summary = match ? decode(match[2]) : null

  if (!slug || !summary) {
    return false
  }

  const summaries = loadedExecutiveSummaries()

  if (!summaries || summaries.get(slug)?.has(summary)) {
    return false
  }

  return checkLive(slug, summary)
}
