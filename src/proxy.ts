import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server'

import {
  BRANDS,
  brandUrl,
  fallbackBrand,
  isEditorialBrandKey,
  isPrimaryHost,
  resolveBrandFromHost,
  takesTrailingSlash,
  withoutTrailingSlash,
} from '@/brands'
import { archiveRecordAvailable, archiveRequest } from '@/lib/archive'
import { ARCHIVE_EDGE_CACHE_HEADER } from '@/lib/archive-edge-purge'
import { CATEGORIES_PATH, isCategoriesQuery } from '@/lib/categories-edge-cache'
import { LEGACY_URL_HEADER } from '@/lib/legacy-redirects'
import { isLegacyRedirectPath } from '@/lib/legacy-routes'
import { FORMER_RESEARCH_PATH, RESEARCH_LISTING_PATH } from '@/lib/links'
import { complianceMattersUploadPath, isWpUploadsPath, WP_UPLOAD_URL_HEADER } from '@/lib/wp-uploads'
import { withoutEmptyListingParams } from '@/lib/shared-listings'
import { findCmsRedirect, findFormerSlugRedirect } from '@/sanity/redirect-route'

const HOME_SLUG_PATH = '/home'
const ARCHIVE_PREFIX = '/archive/'

/** A 301 may sit in browser and CDN caches for an hour; a 302 is never stored, so an editor can change it. */
const REDIRECT_CACHE_CONTROL = { 301: 'public, max-age=3600', 302: 'no-store', 308: 'public, max-age=3600' } as const

/**
 * A former Executive Summary page, `/resource/{report}/{summary}` with any second segment but `pdf` (the generated
 * PDF), with or without a trailing slash: the report's own path is group 1.
 */
const FORMER_SUMMARY_PATH = /^(\/resource\/[^/]+)\/(?!pdf\/?$)[^/]+\/?$/

/**
 * How long Cloudflare keeps an archive article page: a year, the longest Cloudflare honours, so time alone never expires
 * it. Read only by Cloudflare, and only where a Cache Rule makes `/archive/` eligible for cache; browsers and Vercel go by
 * `Cache-Control`. The article never changes; publishing the header or footer purges the cached pages
 * (functions/purge-archive-cache). Anything else, a deploy that changes them included, needs a purge by hand
 * (docs/infrastructure.md §6).
 */
const ARCHIVE_EDGE_CACHE = 'public, max-age=31536000'

/**
 * How long Cloudflare keeps a Categories page (the articles list and its filtered views) of an editorial brand: an
 * hour, as its Most read and date-based blocks are rebuilt hourly anyway. Read only by Cloudflare, and only where a
 * Cache Rule makes `/categories` eligible for cache. Publishing, changing or removing a post purges the list on the
 * post's brands (src/app/api/purge-categories); any other change shows within the hour.
 */
const CATEGORIES_EDGE_CACHE = 'public, max-age=3600'

/**
 * A plain page load that a shared cache may answer: GET or HEAD, no query, no draft mode. Next's own fetches of a page
 * (RSC payloads and prefetches: an `RSC` header, `_rsc` in the query) cannot be told apart here, because Next strips
 * both from the request the proxy sees. The Cloudflare Cache Rule keeps those out (docs/infrastructure.md): Cloudflare
 * keys its cache on the URL alone and ignores `Vary`.
 */
function isPlainPageRequest(request: NextRequest): boolean {
  return (
    (request.method === 'GET' || request.method === 'HEAD') &&
    request.nextUrl.search === '' &&
    !request.cookies.has('__prerender_bypass')
  )
}

/** `privateCache` for a redirect that depends on the visitor's `brand` cookie, which no cache may reuse for another. */
function redirectResponse(location: string | URL, status: 301 | 302 | 308, privateCache = false): NextResponse {
  const response = NextResponse.redirect(location, status)
  response.headers.set('Cache-Control', privateCache ? 'private, no-store' : REDIRECT_CACHE_CONTROL[status])

  return response
}

/**
 * A Server Action call (POST with `Next-Action`) whose `Origin` is `null`, unparsable or another host. Next would abort
 * it with a 500; this answers 403 first. The host is compared as Next compares it (first `x-forwarded-host`, else
 * `host`), so nothing Next accepts is refused. A missing `Origin` passes, as in Next. Other POSTs are left to the routes.
 */
function isCrossOriginServerAction(request: NextRequest): boolean {
  const { headers } = request

  if (request.method !== 'POST' || !headers.has('next-action')) {
    return false
  }

  const origin = headers.get('origin')

  if (origin === null) {
    return false
  }

  const publicHost = headers.get('x-forwarded-host')?.split(',')[0]?.trim() || headers.get('host')

  try {
    return new URL(origin).host !== publicHost
  } catch {
    return true
  }
}

export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  let pathname = request.nextUrl.pathname

  // The sitemap index handler is reachable only as /sitemap.xml (rewritten below), never under its internal name.
  // The same for the legacy redirect handler, reached only through a legacy article path, and the WordPress upload
  // redirect handler, reached only through an upload path.
  if (
    pathname === '/sites' ||
    pathname.startsWith('/sites/') ||
    pathname === '/sitemap-index' ||
    pathname === '/legacy-article' ||
    pathname === '/wp-upload'
  ) {
    return new NextResponse(null, { status: 404 })
  }

  if (isCrossOriginServerAction(request)) {
    return new NextResponse(null, { status: 403, headers: { 'Cache-Control': 'no-store' } })
  }

  const host = request.headers.get('host') ?? ''
  const brand = resolveBrandFromHost(host)
  const resolved = brand ?? fallbackBrand(host, request.cookies.get('brand')?.value)

  if (!resolved) {
    return NextResponse.next()
  }

  // Redirects editors manage in Sanity come first, so one can take over the address of an existing page. A trailing
  // slash is matched too, so `/old/` goes straight to the destination in one hop.
  const { search, origin } = request.nextUrl
  // The hourly refresh of the redirect set runs after the response: waitUntil keeps the invocation alive until it ends.
  const keepAlive = (promise: Promise<unknown>) => event.waitUntil(promise)
  const cmsRedirect = await findCmsRedirect(resolved, { pathname, search, origin }, keepAlive)

  if (cmsRedirect) {
    return redirectResponse(cmsRedirect.location, cmsRedirect.status, !brand)
  }

  // The Company Engagement page's former slugs on ClearView Publishing: `/{former}/…` moves to the same path under the
  // current slug in one 301, the query kept, so a slug change keeps every company profile's old address working. After
  // the CMS redirects, so an editor can still send one of these addresses elsewhere; before the trailing-slash redirect.
  const formerSlug = resolved === 'clearview' ? await findFormerSlugRedirect({ pathname, search, origin }, keepAlive) : null

  if (formerSlug) {
    return redirectResponse(formerSlug, 301, !brand)
  }

  // The home page document has the slug `home`, so `/home` would render the home page a second time. One 301 to `/`,
  // the query kept. After the CMS redirects, so an editor can still send `/home` elsewhere.
  if (withoutTrailingSlash(pathname) === HOME_SLUG_PATH) {
    return redirectResponse(new URL(`/${search}`, origin), 301, !brand)
  }

  // The editorial brands' former Research page, and anything under it, goes to the ClearView research listing, where
  // research reports now live. Before the trailing-slash redirect, so `/research/` takes one hop too. The query is
  // dropped: the listing has filters of its own.
  if (
    isEditorialBrandKey(resolved) &&
    (pathname === FORMER_RESEARCH_PATH || pathname.startsWith(`${FORMER_RESEARCH_PATH}/`))
  ) {
    return redirectResponse(brandUrl('clearview', RESEARCH_LISTING_PATH), 301, !brand)
  }

  // Legacy article URLs, and the other legacy .php pages (ClearView's `/wealthawards/*.php` among them), go to the
  // redirect handler before the trailing-slash redirect below, so `/html/article.php/slug/` reaches its target in one
  // hop. The original path and query travel in a request header, set here on every such request, so a client-sent
  // value never reaches the handler.
  if (isLegacyRedirectPath(pathname, resolved)) {
    const legacy = request.nextUrl.clone()
    legacy.pathname = `/sites/${resolved}/legacy-article`

    const headers = new Headers(request.headers)
    headers.set(LEGACY_URL_HEADER, `${pathname}${search}`)

    const response = NextResponse.rewrite(legacy, { request: { headers } })
    response.headers.set('x-brand', resolved)

    return response
  }

  // Old WordPress upload URLs on ClearView Publishing (Jotform emails and thank-you pages, links to migrated media) go
  // to the upload redirect handler: one 301 to the file on the Sanity CDN, or a plain 404. Before the trailing-slash
  // redirect, so a stray slash costs no extra hop. The path travels in a request header set here, as above. The old
  // static Compliance Matters issues take the same path, as their May 2015 upload.
  const uploadPath =
    resolved === 'clearview' ? (isWpUploadsPath(pathname) ? pathname : complianceMattersUploadPath(pathname)) : null

  if (uploadPath) {
    const upload = request.nextUrl.clone()
    upload.pathname = `/sites/${resolved}/wp-upload`
    upload.search = ''

    const headers = new Headers(request.headers)
    headers.set(WP_UPLOAD_URL_HEADER, uploadPath)

    const response = NextResponse.rewrite(upload, { request: { headers } })
    response.headers.set('x-brand', resolved)

    return response
  }

  // The research reports' former Executive Summary pages are gone: one permanent redirect to the report itself, in
  // ClearView's form, the query kept. A report that does not exist answers 404 there. Before the trailing-slash
  // redirect, so `/resource/{slug}/executive-summary/` takes one hop.
  const formerSummary = resolved === 'clearview' ? FORMER_SUMMARY_PATH.exec(pathname) : null

  if (formerSummary) {
    const report = formerSummary[1]
    const path = takesTrailingSlash(report) ? `${report}/` : report

    return redirectResponse(new URL(`${path}${search}`, origin), 308, !brand)
  }

  const bare = withoutTrailingSlash(pathname)

  // Archive articles: an unknown article or a non-canonical address gets its status here, before the layout streams.
  // Before the trailing-slash redirect and with the `/archive/` prefix in any case, so `/Archive/{id}/old-slug/` reaches
  // the canonical lowercase `/archive/{id}/{slug}` in one 301, and a missing article is a 404 with no hop first.
  const archivePath = /^\/archive\//i.test(bare) ? `${ARCHIVE_PREFIX}${bare.slice(ARCHIVE_PREFIX.length)}` : null
  const archive = archivePath ? await archiveRequest(archivePath, isEditorialBrandKey(resolved)) : null

  if (archive?.action === 'missing') {
    const missing = request.nextUrl.clone()
    missing.pathname = `/sites/${resolved}/archive/missing`

    const response = NextResponse.rewrite(missing)
    response.headers.set('x-brand', resolved)

    return response
  }

  // The archive's own path, or the requested one in its canonical form (lowercase prefix, no trailing slash) when the
  // proxy could not decide (a Worker failure, the archive sitemap files).
  const archiveTarget = archive?.action === 'redirect' ? archive.path : archivePath

  // A plain URL, as for the trailing-slash redirect below: NextURL would put back the trailing slash it was requested with.
  if (archiveTarget && archiveTarget !== pathname) {
    return NextResponse.redirect(new URL(`${archiveTarget}${search}`, origin), 301)
  }

  // Trailing slashes are handled here, not by Next (skipTrailingSlashRedirect in next.config), so the CMS lookup above
  // sees the address as requested. A `trailingSlash` brand (ClearView Publishing, takesTrailingSlash in src/brands.ts) addresses
  // its pages with one slash at the end; the other brands without. Below, `pathname` is the form the routes use.
  const target = BRANDS[resolved].trailingSlash && takesTrailingSlash(bare) ? `${bare}/` : bare

  // The shared listings filters submitted without JavaScript: empty parameters go, with a real redirect before any
  // rendering (a redirect from the page would stream after the layout, as a 200).
  const listingQuery = resolved === 'clearview' ? withoutEmptyListingParams(bare, request.nextUrl.searchParams) : null

  // One 301 to the address in the brand's form, the query kept, the empty listing parameters dropped in the same hop.
  if (target !== pathname || listingQuery !== null) {
    // A plain URL: NextURL would reformat the path when it formats it. One leading slash, so the result can never read
    // as a protocol-relative address (`//host`).
    const path = `/${target.replace(/^\/+/, '')}`
    const query = listingQuery === null ? search : listingQuery && `?${listingQuery}`

    // Private on a host resolved from the `brand` cookie: the form depends on the brand.
    return redirectResponse(new URL(`${path}${query}`, origin), 301, !brand)
  }

  pathname = bare

  const url = request.nextUrl.clone()
  url.pathname =
    pathname === '/sitemap.xml' ? `/sites/${resolved}/sitemap-index` : `/sites/${resolved}${pathname === '/' ? '' : pathname}`

  // An archive article on its canonical address may be kept by Cloudflare (ARCHIVE_EDGE_CACHE), on a known host only.
  // Only once the Worker has returned the record: the page's 200 goes out before the page reads it, so a failure would
  // otherwise be cached as an error page. That check costs a Worker call on each cache miss, none on a hit. The page
  // reads the record again; if that or anything else in its render fails, it purges its own URL after the response
  // (ARCHIVE_EDGE_CACHE_HEADER, src/lib/archive-edge-purge.ts).
  const edgeCache =
    archive?.action === 'render' &&
    archive.indexedId !== null &&
    brand !== null &&
    isPlainPageRequest(request) &&
    (await archiveRecordAvailable(archive.indexedId))

  // The Categories page of an editorial brand on a known host, with the list's own parameters only: any other
  // parameter would give one page any number of cached addresses. Next's own fetches are kept out by the Cache Rule,
  // as for the archive.
  const categoriesEdgeCache =
    pathname === CATEGORIES_PATH &&
    brand !== null &&
    isEditorialBrandKey(resolved) &&
    (request.method === 'GET' || request.method === 'HEAD') &&
    !request.cookies.has('__prerender_bypass') &&
    isCategoriesQuery(request.nextUrl.searchParams)

  // The header is the proxy's alone: one sent by the client is removed.
  let response: NextResponse

  if (edgeCache || categoriesEdgeCache || request.headers.has(ARCHIVE_EDGE_CACHE_HEADER)) {
    const headers = new Headers(request.headers)
    headers.delete(ARCHIVE_EDGE_CACHE_HEADER)

    // The address Cloudflare keys the page on, on a live host only: staging and preview hosts have no Cloudflare.
    if ((edgeCache || categoriesEdgeCache) && isPrimaryHost(host)) {
      const query = categoriesEdgeCache ? request.nextUrl.search : ''

      headers.set(ARCHIVE_EDGE_CACHE_HEADER, `https://${BRANDS[resolved].host}${request.nextUrl.pathname}${query}`)
    }

    response = NextResponse.rewrite(url, { request: { headers } })
  } else {
    response = NextResponse.rewrite(url)
  }

  response.headers.set('x-brand', resolved)

  if (edgeCache) {
    response.headers.set('Cloudflare-CDN-Cache-Control', ARCHIVE_EDGE_CACHE)
  } else if (categoriesEdgeCache) {
    response.headers.set('Cloudflare-CDN-Cache-Control', CATEGORIES_EDGE_CACHE)
  }

  return response
}

export const config = {
  // archive-media is rewritten to the archive Worker in next.config and must keep its path.
  // Dotted paths are skipped, so robots.txt, llms.txt, the sitemaps and the legacy .php paths are listed on their own.
  matcher: [
    '/((?!api|archive-media/|_next/static|_next/image|.*\\..*).*)',
    // The internal prefix with a dotted last segment (/sites/{brand}/robots.txt), so the 404 above covers it too.
    '/sites/:path*',
    '/robots.txt',
    '/favicon.ico',
    '/llms.txt',
    '/sitemap.xml',
    '/sitemap/:file',
    '/archive/sitemap/:file',
    // The oldest static archive files, `/archive/{title}_{id}.html` (parseLegacyHtmlArchiveId in src/lib/archive.ts).
    '/archive/:file([^/]+_\\d+\\.html)',
    // Old WordPress uploads on ClearView Publishing, all dotted file names.
    '/wp-content/uploads/:path*',
    // Old static Compliance Matters issues on ClearView Publishing (complianceMattersUploadPath).
    '/compliancematters/issues/:path*',
    '/article.php',
    '/article.php/:path*',
    '/html/article.php',
    '/html/article.php/:path*',
    // The other legacy pages (isLegacyPagePath in src/lib/legacy-routes.ts), at the root and under /html/, also with the
    // marker a Cloudflare rewrite appends to paths ending in .php (LEGACY_PHP_SUFFIX in src/lib/legacy-redirects.ts).
    '/section.php',
    '/section.php/_',
    '/html/section.php',
    '/html/section.php/_',
    '/page.php',
    '/page.php/_',
    '/html/page.php',
    '/html/page.php/_',
    '/index.php',
    '/index.php/_',
    '/html/index.php',
    '/html/index.php/_',
    '/register.php',
    '/register.php/_',
    '/html/register.php',
    '/html/register.php/_',
    '/registernow.php',
    '/registernow.php/_',
    '/html/registernow.php',
    '/html/registernow.php/_',
    '/subscribe.php',
    '/subscribe.php/_',
    '/html/subscribe.php',
    '/html/subscribe.php/_',
    '/wealthtalk.php',
    '/wealthtalk.php/_',
    '/html/wealthtalk.php',
    '/html/wealthtalk.php/_',
    '/printarticle.php',
    '/printarticle.php/_',
    '/html/printarticle.php',
    '/html/printarticle.php/_',
    '/sharearticle.php',
    '/sharearticle.php/_',
    '/html/sharearticle.php',
    '/html/sharearticle.php/_',
    '/wtawardsarchive.php',
    '/wtawardsarchive.php/_',
    '/html/wtawardsarchive.php',
    '/html/wtawardsarchive.php/_',
    '/guestarticlearchive.php',
    '/guestarticlearchive.php/_',
    '/html/guestarticlearchive.php',
    '/html/guestarticlearchive.php/_',
    '/wtexpertviewarchive.php',
    '/wtexpertviewarchive.php/_',
    '/html/wtexpertviewarchive.php',
    '/html/wtexpertviewarchive.php/_',
    '/sponsporedarchive.php',
    '/sponsporedarchive.php/_',
    '/html/sponsporedarchive.php',
    '/html/sponsporedarchive.php/_',
    '/archive_read.php',
    '/archive_read.php/_',
    '/html/archive_read.php',
    '/html/archive_read.php/_',
    '/login.php',
    '/login.php/_',
    '/html/login.php',
    '/html/login.php/_',
    // ClearView Publishing's old awards pages, `/wealthawards/{file}.php`.
    '/wealthawards/:file',
    '/wealthawards/:file/_',
  ],
}
