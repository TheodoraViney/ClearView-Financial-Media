import { BRANDS, EDITORIAL_BRAND_KEYS, type EditorialBrandKey } from '../../../src/brands'
import { resolveLegacyRedirect } from '../../../src/lib/legacy-resolve'
import { isLegacyRedirectPath } from '../../../src/lib/legacy-routes'

import { legacyRedirectData, type AssetsBinding } from './data'

/**
 * Answers the redirects of legacy `.php` addresses on the three editorial domains at the edge, before the cache and
 * the origin, with the decision the site's own handler makes: `resolveLegacyRedirect` in `src/lib/legacy-resolve.ts`,
 * the same source file, over the same map (`data/legacy-redirects/`, shipped as this Worker's assets).
 *
 * It answers one case only: a GET or HEAD on an editorial primary host for a legacy address that has a target. The
 * answer is the site's: same status, same `Location`, same `Cache-Control`, no body. Everything else goes to the
 * origin as it came: a miss (the site renders the brand's Page not found and logs the miss), an address the site's
 * proxy does not hand to its handler, another host or method, a failed read and any error. Without its routes the
 * Worker never runs, and the site answers everything as before.
 */

export interface Env {
  ASSETS: AssetsBinding
  /** "301" once destinations are confirmed under live traffic, as the site's variable of the same name. */
  LEGACY_REDIRECT_STATUS?: string
}

/** The hosts answered: each editorial brand's primary host. The apex host is redirected to it by the origin. */
const HOST_BRANDS = new Map<string, EditorialBrandKey>(EDITORIAL_BRAND_KEYS.map((key) => [BRANDS[key].host, key]))

/**
 * Sent with the redirect as the origin sends them on every path (`headers()` in next.config.ts), so a browser that
 * only ever meets a redirect still gets them.
 */
const ORIGIN_HEADERS = {
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
}

/** Tells who answered: `hit` on a redirect from this Worker. A response from the origin carries no such header. */
const WORKER_HEADER = 'x-legacy-worker'

export type Decision =
  | { action: 'redirect'; status: 301 | 302; headers: Record<string, string> }
  /** `reason` is for the diagnostic answer and the tests; the request goes to the origin untouched. */
  | { action: 'pass'; reason: 'method' | 'host' | 'path' | 'miss' | 'unavailable' }

/** What to do with a request, from its method and URL alone. Rejects on an error: the caller passes the request on. */
export async function decide(method: string, requestUrl: string, env: Env): Promise<Decision> {
  if (method !== 'GET' && method !== 'HEAD') {
    return { action: 'pass', reason: 'method' }
  }

  const url = new URL(requestUrl)
  const brand = HOST_BRANDS.get(url.hostname)

  if (!brand) {
    return { action: 'pass', reason: 'host' }
  }

  // The proxy's legacy branch (isLegacyRedirectPath) runs only for paths its matcher lists (src/proxy.ts). Of the
  // paths that branch accepts, the matcher leaves out those with an empty segment: Next answers `//` with its own
  // redirect to the single-slash path before the proxy.
  if (url.pathname.includes('//') || !isLegacyRedirectPath(url.pathname, brand)) {
    return { action: 'pass', reason: 'path' }
  }

  // The path and query as the proxy hands them to the handler, with or without the Cloudflare marker.
  const result = await resolveLegacyRedirect(brand, `${url.pathname}${url.search}`, legacyRedirectData(env.ASSETS), env.LEGACY_REDIRECT_STATUS)

  if (result.kind !== 'redirect') {
    return { action: 'pass', reason: result.kind }
  }

  return {
    action: 'redirect',
    status: result.status,
    headers: {
      Location: result.location,
      'Cache-Control': result.cacheControl,
      ...ORIGIN_HEADERS,
      // The proxy sets it on every response of the brand.
      'x-brand': brand,
      [WORKER_HEADER]: 'hit',
    },
  }
}

/**
 * workers.dev has no origin behind it, so nothing can be passed on. There the Worker answers what it would do on the
 * host named in `x-legacy-host`: the redirect itself, or a plain text line with the reason it would pass the request.
 * On a zone route the header is ignored.
 */
async function diagnostic(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  url.hostname = request.headers.get('x-legacy-host') ?? ''

  let decision: Decision | { action: 'error'; reason: string }

  try {
    decision = await decide(request.method, url.toString(), env)
  } catch (error) {
    decision = { action: 'error', reason: String(error) }
  }

  if (decision.action === 'redirect') {
    return new Response(null, decision)
  }

  return new Response(`${decision.action}: ${decision.reason}\n`, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
      [WORKER_HEADER]: decision.action,
    },
  })
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // An uncaught error sends the request to the origin instead of an error page.
    ctx.passThroughOnException()

    if (new URL(request.url).hostname.endsWith('.workers.dev')) {
      return diagnostic(request, env)
    }

    let decision: Decision

    try {
      decision = await decide(request.method, request.url, env)
    } catch (error) {
      console.error('legacy redirects: passed to the origin after an error', error)

      return fetch(request)
    }

    // The request as it came, to the origin through the zone's cache: the site answers it as it does without the Worker.
    return decision.action === 'redirect' ? new Response(null, decision) : fetch(request)
  },
} satisfies ExportedHandler<Env>
