import type { Instrumentation } from 'next'

/** Addresses a purge was already scheduled for on this instance, so the errors of one render purge once. */
const scheduled = new Map<string, number>()
const DEDUPE_MS = 60_000

/**
 * The platform's per-request context, whose `waitUntil` keeps the function alive after the response: the one Next's own
 * `after()` uses (next/dist/server/after/builtin-request-context.js), else Vercel's.
 */
type RequestContext = { get?: () => { waitUntil?: (promise: Promise<unknown>) => void } | undefined }

/**
 * A server error in a render that Cloudflare may keep: an archive article (ARCHIVE_EDGE_CACHE_HEADER, set by the proxy).
 * Its 200 has already gone out with the error boundary in it, so the page purges its own address once the response
 * has ended (src/lib/archive-edge-purge.ts). Next reports here every error of the render, in the page, the layout or
 * any component below, whichever boundary caught it; a 404 or a redirect is not an error and is not reported.
 */
export const onRequestError: Instrumentation.onRequestError = async (_error, request) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') {
    return
  }

  const { ARCHIVE_EDGE_CACHE_HEADER, archivePageBrand, purgeArchivePage } = await import('@/lib/archive-edge-purge')
  const url = request.headers[ARCHIVE_EDGE_CACHE_HEADER]
  const brand = typeof url === 'string' ? archivePageBrand(url) : null

  if (!brand || typeof url !== 'string') {
    return
  }

  const now = Date.now()

  if (now - (scheduled.get(url) ?? 0) < DEDUPE_MS) {
    return
  }

  scheduled.set(url, now)

  for (const [key, at] of scheduled) {
    if (now - at >= DEDUPE_MS) scheduled.delete(key)
  }

  const purge = purgeArchivePage(brand, url)
  const contexts = globalThis as Record<symbol, RequestContext | undefined>
  const waitUntil = [Symbol.for('@next/request-context'), Symbol.for('@vercel/request-context')]
    .map((symbol) => contexts[symbol]?.get?.()?.waitUntil)
    .find((candidate) => candidate !== undefined)

  // On Vercel the purge runs after the response; elsewhere (next start) the process keeps running anyway.
  if (waitUntil) {
    waitUntil(purge)
  } else {
    void purge
  }
}
