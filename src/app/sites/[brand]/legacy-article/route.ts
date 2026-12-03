import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { NextRequest } from 'next/server'

import { brandOrigin, canonicalBrand, isEditorialBrandKey, type EditorialBrandKey } from '@/brands'
import { archiveArticlePath, getArchiveRecord } from '@/lib/archive'
import {
  LEGACY_REDIRECTS_DIR,
  LEGACY_URL_HEADER,
  legacyKey,
  legacyShard,
  parseLegacyTarget,
  withoutLegacyPhpSuffix,
} from '@/lib/legacy-redirects'
import { isLegacyPagePath, legacyPrintArticleId, resolveLegacyPage } from '@/lib/legacy-routes'

/**
 * Redirects a legacy article URL (`/html/article.php/...`, `/article.php/...`)
 * to its archive page on the article's canonical brand (brandOrigin), the URL
 * the page names as canonical, in one hop. The proxy rewrites those paths here
 * with the original path and query in the `x-legacy-url` request header.
 *
 * The other legacy pages (`section.php`, `page.php`, `index.php` and the like,
 * see `src/lib/legacy-routes.ts`) come here too and stay on the request's host,
 * or go to ClearView Publishing. A print or share view
 * (`printarticle.php?id=N`, `sharearticle.php?id=N`) goes to the canonical
 * archive page of article N, found by id in the archive rather than in the map.
 *
 * The target comes from the generated map in `data/legacy-redirects/`, read
 * one shard at a time from the deployment (see `outputFileTracingIncludes` in
 * next.config). A path missing from the map is a 404, not a redirect to the
 * home page, which search engines would treat as a soft 404.
 *
 * `LEGACY_REDIRECT_STATUS` is 302 until destinations are confirmed under live
 * traffic, then 301.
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

/**
 * The map value for a legacy article path: the path as requested first, then without its trailing slashes, since the
 * proxy hands the path over before its own trailing-slash redirect.
 */
async function lookupLegacyTarget(pathname: string, searchParams: URLSearchParams): Promise<string | undefined> {
  const key = legacyKey(pathname, searchParams)
  const value = (await loadShard(legacyShard(key)))[key]
  const bare = pathname.replace(/\/+$/, '')

  if (value !== undefined || bare === pathname || bare === '') {
    return value
  }

  const bareKey = legacyKey(bare, searchParams)

  return (await loadShard(legacyShard(bareKey)))[bareKey]
}

/** Not a 404, which would tell search engines the page is gone. */
function unavailable(): Response {
  return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } })
}

export async function GET(request: NextRequest, { params }: RouteContext<'/sites/[brand]/legacy-article'>) {
  const { brand } = await params
  const legacyUrl = request.headers.get(LEGACY_URL_HEADER)
  const host = request.headers.get('host')

  if (!isEditorialBrandKey(brand) || !legacyUrl || !host) {
    return notFound()
  }

  const legacy = new URL(legacyUrl, 'http://legacy.invalid')
  // `/html/article.php/_` (the Cloudflare marker on a bare `.php` path) reads as `/html/article.php`.
  const unmarked = withoutLegacyPhpSuffix(legacy.pathname)

  if (unmarked !== legacy.pathname) {
    legacy.pathname = unmarked
  }
  // A brand: the path on that brand's origin. Null: the path (or absolute URL) on the request's own host.
  let target: { brand: EditorialBrandKey | null; path: string } | undefined

  if (isLegacyPagePath(legacy.pathname)) {
    const printId = legacyPrintArticleId(legacy.pathname, legacy.searchParams)

    if (printId !== null) {
      try {
        const record = await getArchiveRecord(printId)
        const home = record && canonicalBrand(record.publications, brand)

        target = record && home && isEditorialBrandKey(home) ? { brand: home, path: archiveArticlePath(record) } : undefined
      } catch {
        // The archive is unreachable or too slow.
        return unavailable()
      }
    } else {
      const page = resolveLegacyPage(legacy.pathname, legacy.searchParams)
      target = page ? { brand: null, path: page.path } : undefined
    }
  } else {
    const value = await lookupLegacyTarget(legacy.pathname, legacy.searchParams)
    const parsed = value === undefined ? undefined : parseLegacyTarget(value)

    // A value without a brand (a section target, or a map built before targets carried one) stays on the request's host.
    if (parsed && (parsed.brand === null || isEditorialBrandKey(parsed.brand))) {
      target = { brand: parsed.brand, path: parsed.path }
    }
  }

  if (target === undefined) {
    // Logged so misses under live traffic can be reviewed after cutover.
    console.warn(`legacy redirect miss: ${host} ${legacy.pathname}${legacy.search}`)

    return notFound()
  }

  const status = process.env.LEGACY_REDIRECT_STATUS === '301' ? 301 : 302
  // A target with a brand goes to that brand's origin for this environment, the origin its canonical names. Otherwise
  // the host the reader came in on; an absolute target (ClearView Publishing) keeps its own origin. The request URL
  // itself carries the server's own host, not the reader's.
  const protocol = request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(/:$/, '')
  const base = target.brand ? brandOrigin(target.brand) : `${protocol}://${host}`

  return new Response(null, {
    status,
    headers: {
      Location: new URL(target.path, base).toString(),
      // Browsers keep no copy of a 302, so a corrected map reaches them on the next visit.
      'Cache-Control': status === 301 ? 'public, max-age=86400' : 'no-store',
    },
  })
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
