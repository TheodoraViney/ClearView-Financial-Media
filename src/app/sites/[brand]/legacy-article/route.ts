import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { NextRequest } from 'next/server'

import {
  brandOrigin,
  brandPath,
  isBrandKey,
  isEditorialBrandKey,
  type BrandKey,
} from '@/brands'
import { archiveArticlePath } from '@/lib/archive'
import { archiveIndexEntry } from '@/lib/archive-index'
import { movedToCms } from '@/lib/archive-moved'
import {
  LEGACY_REDIRECTS_DIR,
  LEGACY_URL_HEADER,
  legacyArticleId,
  legacyGarbledArticleId,
  legacyKeyCandidates,
  legacyLooseKeyCandidates,
  legacyShard,
  parseLegacyTarget,
  withoutLegacyPhpSuffix,
} from '@/lib/legacy-redirects'
import { isLegacyPagePath, legacyPrintArticleId, resolveLegacyPage } from '@/lib/legacy-routes'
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
 * The target comes from the generated map in `data/legacy-redirects/`, read
 * one shard at a time from the deployment (see `outputFileTracingIncludes` in
 * next.config). The map holds the URLs of the legacy sitemaps. Search engines
 * also know other spellings of the same articles: `?id=N` alone, `?id=N&page=2`,
 * a retitled path with the same id, a title in another case. A URL the map
 * misses is tried with an unencoded `?` read back into the title, each key as
 * spelled and then in lower case (the map stores keys in lower case), then by
 * its id in the archive (as a print view), then by its loose title key (punctuation, encoding and `/html/` aside,
 * `legacyLooseKey`). What is
 * still missing is a 404, not a redirect to the home page, which search
 * engines would treat as a soft 404.
 *
 * `LEGACY_REDIRECT_STATUS` is 302 until destinations are confirmed under live
 * traffic, then 301.
 */

// Shards never change within a deployment. Kept per instance, so repeat hits skip the disk.
const shards = new Map<string, Promise<Record<string, string>>>()

/** A failed read of a map shard or of the archive: the handler answers 503, a temporary failure, not 404. */
class UnavailableError extends Error {}

/** Runs a read of a shard or of the archive; a failure is logged and becomes an UnavailableError. */
async function read<T>(what: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    console.error(`legacy redirect: ${what} unavailable`, error)
    throw new UnavailableError(what)
  }
}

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

/** The map value for the first of the keys the map holds. */
async function lookupLegacyTarget(keys: readonly string[]): Promise<string | undefined> {
  for (const key of keys) {
    const shard = legacyShard(key)
    const value = (await read(`shard ${shard}`, () => loadShard(shard)))[key]

    if (value !== undefined) {
      return value
    }
  }

  return undefined
}

// ClearView only for a moved article's resource.
type Target = { brand: BrandKey | null; path: string }

/** Archive article `id` on its canonical brand (or the post or resource it became), or undefined when the archive has no such article. Throws when the sitemap data cannot be read. */
async function archiveTarget(id: number): Promise<Target | undefined> {
  // An article brought into the CMS: the post or ClearView resource it became.
  const moved = movedToCms(id)

  if (moved) {
    return moved
  }

  // The archive index and sitemap data, not the archive Worker: they list every archived article on its canonical
  // brand (its first publication), as canonicalBrand() names it.
  const indexed = archiveIndexEntry(id)
  const slug = indexed && (await read(`archive sitemap ${indexed.brand}`, () => archiveSitemapSlug(indexed.brand, id)))

  return indexed && slug !== undefined ? { brand: indexed.brand, path: archiveArticlePath({ id, slug }) } : undefined
}

/** A path on the current host: one leading `/`, not `//` or `/\`, which browsers read as another host. */
const LOCAL_PATH = /^\/(?![/\\])/

/**
 * A map value as a target, if its brand is known and its path stays on a host of ours. A value without a brand stays
 * on the request's host.
 */
function mapTarget(value: string | undefined): Target | undefined {
  const parsed = value === undefined ? undefined : parseLegacyTarget(value)

  if (!parsed || !LOCAL_PATH.test(parsed.path)) {
    return undefined
  }

  if (parsed.brand === null) {
    return { brand: null, path: parsed.path }
  }

  if (isEditorialBrandKey(parsed.brand)) {
    return { brand: parsed.brand, path: parsed.path }
  }

  // ClearView Publishing carries no archive: only the resource a moved article became.
  return parsed.brand === 'clearview' && parsed.path.startsWith('/resource/')
    ? { brand: 'clearview', path: parsed.path }
    : undefined
}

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

  const legacy = new URL(legacyUrl, 'http://legacy.invalid')
  // `/html/article.php/_` (the Cloudflare marker on a bare `.php` path) reads as `/html/article.php`.
  const unmarked = withoutLegacyPhpSuffix(legacy.pathname)

  if (unmarked !== legacy.pathname) {
    legacy.pathname = unmarked
  }
  // A brand: the path on that brand's origin. Null: the path (or absolute URL) on the request's own host.
  let target: Target | undefined

  try {
    if (isLegacyPagePath(legacy.pathname, brand)) {
      const printId = legacyPrintArticleId(legacy.pathname, legacy.searchParams)

      if (printId !== null && isEditorialBrandKey(brand)) {
        target = await archiveTarget(printId)
      } else {
        const page = resolveLegacyPage(legacy.pathname, legacy.searchParams, brand)
        target = page ? { brand: null, path: page.path } : undefined
      }
    } else if (isEditorialBrandKey(brand)) {
      // As spelled first: only spellings that differ just in case from another article's are stored that way.
      const keys = legacyKeyCandidates(legacy.pathname, legacy.search)
      target = mapTarget(await lookupLegacyTarget([...keys, ...keys.map((key) => key.toLowerCase())]))

      const id = target
        ? null
        : (legacyArticleId(legacy.search) ?? legacyGarbledArticleId(legacy.pathname, legacy.search))

      if (id !== null) {
        target = await archiveTarget(id)
      }

      // Last, the title as the legacy site matched it: a link that spells it with other punctuation, encoding or prefix.
      if (!target) {
        target = mapTarget(await lookupLegacyTarget(legacyLooseKeyCandidates(legacy.pathname, legacy.search)))
      }
    }
  } catch (error) {
    // A shard or the archive could not be read (logged in `read`). Any other error is a bug: let it surface as a 500.
    if (error instanceof UnavailableError) {
      return unavailable()
    }

    throw error
  }

  if (target === undefined) {
    // Logged so misses under live traffic can be reviewed after cutover.
    console.warn(`legacy redirect miss: ${brand} ${legacy.pathname}${legacy.search}`)

    return brandNotFound(brand)
  }

  const status = process.env.LEGACY_REDIRECT_STATUS === '301' ? 301 : 302
  // A target with a brand goes to that brand's origin for this environment, the origin its canonical names. Otherwise
  // a relative path, so the reader stays on the host they came in on (also on previews and local ports); an absolute
  // target (ClearView Publishing) keeps its own origin. The path takes the target brand's form (brandPath): ClearView's
  // ends in `/`, so the reader gets there in one hop.
  const location = target.brand
    ? new URL(brandPath(target.brand, target.path), brandOrigin(target.brand)).toString()
    : target.path

  return new Response(null, {
    status,
    headers: {
      Location: location,
      // Browsers keep no copy of a 302, so a corrected map reaches them on the next visit.
      'Cache-Control': status === 301 ? 'public, max-age=86400' : 'no-store',
    },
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
