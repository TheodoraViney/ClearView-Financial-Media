import type { Instrumentation } from 'next'

/** Addresses a purge was already scheduled for on this instance, so the errors of one render purge once. */
const scheduled = new Map<string, number>()
const DEDUPE_MS = 60_000
/** The archive article page (src/app/sites/[brand]/archive/[id]/[[...slug]]), as Next names it in `context.routePath`. */
const ARCHIVE_ARTICLE_ROUTE = '/sites/[brand]/archive/[id]/[[...slug]]'
/** The Categories page (src/app/sites/[brand]/categories), kept by Cloudflare for an hour. */
const CATEGORIES_ROUTE = '/sites/[brand]/categories'

/**
 * The platform's per-request context, whose `waitUntil` keeps the function alive after the response: the one Next's own
 * `after()` uses (next/dist/server/after/builtin-request-context.js), else Vercel's.
 */
type RequestContext = { get?: () => { waitUntil?: (promise: Promise<unknown>) => void } | undefined }

/**
 * A server error in a render that Cloudflare may keep: an archive article or the Categories page
 * (ARCHIVE_EDGE_CACHE_HEADER, set by the proxy).
 * Its 200 has already gone out with the error boundary in it, so the page purges its own address once the response
 * has ended (src/lib/archive-edge-purge.ts). Next reports here every error of the render, in the page, the layout or
 * any component below, whichever boundary caught it; a 404 or a redirect is not an error and is not reported.
 */
export const onRequestError: Instrumentation.onRequestError = async (_error, request, context) => {
  // Only a render of these two routes, where the proxy sets the header and removes one sent by the client.
  // Elsewhere (other rewrites, routes outside the proxy's matcher) a client could send it to purge any such URL.
  const route = context.routePath.replace(/\/page$/, '')

  if (
    process.env.NEXT_RUNTIME !== 'nodejs' ||
    context.routeType !== 'render' ||
    (route !== ARCHIVE_ARTICLE_ROUTE && route !== CATEGORIES_ROUTE)
  ) {
    return
  }

  const { ARCHIVE_EDGE_CACHE_HEADER, archivePageBrand, purgeArchivePage } = await import('@/lib/archive-edge-purge')
  const url = request.headers[ARCHIVE_EDGE_CACHE_HEADER]
  const brand = typeof url === 'string' ? archivePageBrand(url) : null

  if (!brand || typeof url !== 'string') {
    // Expected for a request Cloudflare may not keep (a query, a staging host, a Worker failure the proxy saw). On a
    // plain article URL of a live host it means the proxy's header did not reach the render, and nothing purges the page.
    console.warn(`archive: render of ${request.path} failed without ${ARCHIVE_EDGE_CACHE_HEADER}, no purge`)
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
