import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { NextRequest } from 'next/server'

import { brandOrigin, isBrandKey, type BrandKey } from '@/brands'
import { archiveIndexEntry } from '@/lib/archive-index'
import { movedToCms } from '@/lib/archive-moved'
import { LEGACY_REDIRECTS_DIR, LEGACY_URL_HEADER } from '@/lib/legacy-redirects'
import { resolveLegacyRedirect, type LegacyRedirectData } from '@/lib/legacy-resolve'
import { archiveSitemapSlug } from '@/lib/sitemap'

/**
 * Redirects a legacy article URL (`/html/article.php/...`, `/article.php/...`)
 * to its archive page on the article's canonical brand (brandOrigin), the URL
 * the page names as canonical, in one hop; an article brought into the CMS
 * (`src/lib/archive-moved.ts`) goes to its post, or to its ClearView resource. Nothing here reads the request's
 * Host or forwarding headers: a target on the request's own host is sent as a
 * relative Location, which the browser resolves against the URL it asked for. The proxy rewrites those paths here
 * with the original path and query in the `x-legacy-url` request header.
 *
 * The other legacy pages (`section.php`, `page.php`, `index.php` and the like,
 * see `src/lib/legacy-routes.ts`) come here too and stay on the request's host,
 * or go to ClearView Publishing. A print or share view
 * (`printarticle.php?id=N`, `sharearticle.php?id=N`) goes to the canonical
 * archive page of article N, found by id in the archive rather than in the map.
 * On ClearView Publishing only the old awards pages (`/wealthawards/*.php`)
 * come here, each to its event page; an unknown one is a 404.
 *
 * Where a URL leads is decided in `src/lib/legacy-resolve.ts` (resolveLegacyRedirect), from the generated map in
 * `data/legacy-redirects/` and the archive data. This file gives it the readers of that data as shipped with the
 * deployment (see `outputFileTracingIncludes` in next.config) and turns its result into a response. On the editorial
 * domains a Cloudflare Worker (`infra/legacy-redirects-worker`) answers the redirects with the same function before
 * they reach the site; a miss, and every request when the Worker is off or fails, is answered here.
 *
 * `LEGACY_REDIRECT_STATUS` is 302 until destinations are confirmed under live
 * traffic, then 301. The Worker has a variable of the same name: change both together.
 */

// Shards never change within a deployment. Kept per instance, so repeat hits skip the disk.
const shards = new Map<string, Promise<Record<string, string>>>()

function loadShard(name: string): Promise<Record<string, string>> {
  let shard = shards.get(name)

  if (!shard) {
    // The shards ship through outputFileTracingIncludes. The ignore comment stops the bundler from tracing the
    // whole project for this dynamic path.
    shard = readFile(path.join(/* turbopackIgnore: true */ process.cwd(), LEGACY_REDIRECTS_DIR, name), 'utf8').then(
      (text) => JSON.parse(text) as Record<string, string>,
    )
    // A failed read is retried on the next request rather than cached.
    shard.catch(() => shards.delete(name))
    shards.set(name, shard)
  }

  return shard
}

/** The map and the archive data of this deployment. */
const DATA: LegacyRedirectData = { shard: loadShard, archiveIndexEntry, archiveSitemapSlug, movedToCms }

/** Not a 404, which would tell search engines the page is gone. */
function unavailable(): Response {
  return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } })
}

export async function GET(request: NextRequest, { params }: RouteContext<'/sites/[brand]/legacy-article'>) {
  const { brand } = await params
  const legacyUrl = request.headers.get(LEGACY_URL_HEADER)

  if (!isBrandKey(brand) || !legacyUrl) {
    return notFound()
  }

  // A failed read is answered 503 (logged by the resolver). Any other error is a bug: it surfaces as a 500.
  const result = await resolveLegacyRedirect(brand, legacyUrl, DATA, process.env.LEGACY_REDIRECT_STATUS)

  if (result.kind === 'unavailable') {
    return unavailable()
  }

  if (result.kind === 'miss') {
    // Logged so misses under live traffic can be reviewed after cutover.
    console.warn(`legacy redirect miss: ${brand} ${result.url}`)

    return brandNotFound(brand)
  }

  return new Response(null, {
    status: result.status,
    headers: { Location: result.location, 'Cache-Control': result.cacheControl },
  })
}

/** A path the proxy always serves as the brand's Page not found, with a 404 status (`archive/missing`). */
const BRAND_NOT_FOUND_PATH = '/archive/missing'

const BRAND_NOT_FOUND_TIMEOUT_MS = 3000

/** How long an instance reuses a brand's Page not found before it fetches the page again. */
const BRAND_NOT_FOUND_TTL_MS = 10 * 60 * 1000

/** Per brand, the page fetched (or being fetched) and when it goes stale. A failed fetch is never kept. */
const brandNotFoundPages = new Map<BrandKey, { html: Promise<string | null>; expires: number }>()

/**
 * The brand's own Page not found, with header, footer and search, fetched from the brand's origin for this environment
 * (on a branch preview, the staging host). A route handler cannot render the not-found page itself. The page is the
 * same for every miss, so an instance keeps it for BRAND_NOT_FOUND_TTL_MS: bots walking dead legacy URLs would
 * otherwise cost a second function call per miss. Should the fetch fail, the plain page below.
 */
async function brandNotFound(brand: BrandKey): Promise<Response> {
  const html = await brandNotFoundHtml(brand)

  if (html === null) {
    return notFound()
  }

  return new Response(html, {
    status: 404,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

function brandNotFoundHtml(brand: BrandKey): Promise<string | null> {
  const now = Date.now()
  const kept = brandNotFoundPages.get(brand)

  if (kept && kept.expires > now) {
    return kept.html
  }

  // Concurrent misses share one fetch.
  const html = fetchBrandNotFound(brand)
  brandNotFoundPages.set(brand, { html, expires: now + BRAND_NOT_FOUND_TTL_MS })

  void html.then((page) => {
    if (page === null && brandNotFoundPages.get(brand)?.html === html) {
      brandNotFoundPages.delete(brand)
    }
  })

  return html
}

async function fetchBrandNotFound(brand: BrandKey): Promise<string | null> {
  const url = new URL(BRAND_NOT_FOUND_PATH, brandOrigin(brand))

  try {
    const page = await fetch(url, {
      cache: 'no-store',
      headers: { Accept: 'text/html' },
      signal: AbortSignal.timeout(BRAND_NOT_FOUND_TIMEOUT_MS),
    })

    if (page.status === 404 && page.headers.get('content-type')?.startsWith('text/html')) {
      return await page.text()
    }

    await page.body?.cancel()
    console.error(`legacy redirect: ${url} answered ${page.status} ${page.headers.get('content-type')}, plain 404 sent`)
  } catch (error) {
    console.error(`legacy redirect: ${url} unavailable, plain 404 sent`, error)
  }

  return null
}

function notFound(): Response {
  return new Response(
    '<!doctype html><meta charset="utf-8"><title>Page not found</title><p>This page does not exist. <a href="/">Go to the home page</a>.</p>\n',
    {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    },
  )
}
