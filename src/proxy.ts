import { NextResponse, type NextRequest } from 'next/server'

import { fallbackBrand, isEditorialBrandKey, resolveBrandFromHost } from '@/brands'
import { archiveRequest } from '@/lib/archive'
import { isLegacyArticlePath, LEGACY_URL_HEADER } from '@/lib/legacy-redirects'
import { withoutEmptyListingParams } from '@/lib/shared-listings'
import { findCmsRedirect } from '@/sanity/redirect-route'
import { isMissingExecutiveSummary } from '@/sanity/summary-route'

/** A 301 may sit in browser and CDN caches for an hour; a 302 is never stored, so an editor can change it. */
const REDIRECT_CACHE_CONTROL = { 301: 'public, max-age=3600', 302: 'no-store' } as const

function redirectResponse(location: string | URL, status: 301 | 302): NextResponse {
  const response = NextResponse.redirect(location, status)
  response.headers.set('Cache-Control', REDIRECT_CACHE_CONTROL[status])

  return response
}

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // The sitemap index handler is reachable only as /sitemap.xml (rewritten below), never under its internal name.
  // The same for the legacy redirect handler, reached only through a legacy article path.
  if (
    pathname === '/sites' ||
    pathname.startsWith('/sites/') ||
    pathname === '/sitemap-index' ||
    pathname === '/legacy-article'
  ) {
    return new NextResponse(null, { status: 404 })
  }

  const brand = resolveBrandFromHost(request.headers.get('host') ?? '')
  const resolved = brand ?? fallbackBrand(request.cookies.get('brand')?.value)

  if (!resolved) {
    return NextResponse.next()
  }

  // Redirects editors manage in Sanity come first, so one can take over the address of an existing page. A trailing
  // slash is matched too, so `/old/` goes straight to the destination in one hop.
  const { search, origin } = request.nextUrl
  const cmsRedirect = await findCmsRedirect(resolved, { pathname, search, origin })

  if (cmsRedirect) {
    return redirectResponse(cmsRedirect.location, cmsRedirect.status)
  }

  // Trailing slashes are removed here, not by Next (skipTrailingSlashRedirect in next.config), so the CMS lookup above
  // sees the address as requested. One 301 to the same path without them, query kept.
  if (pathname.length > 1 && pathname.endsWith('/')) {
    // A plain URL: NextURL would put the slash back when it formats the path. One leading slash, so the result can
    // never read as a protocol-relative address (`//host`).
    const path = `/${pathname.replace(/^\/+|\/+$/g, '')}`
    const bare = new URL(`${path}${search}`, origin)

    return redirectResponse(bare, 301)
  }

  // The shared listings filters submitted without JavaScript: empty parameters go, with a real redirect before any
  // rendering (a redirect from the page would stream after the layout, as a 200).
  const listingQuery = resolved === 'clearview' ? withoutEmptyListingParams(pathname, request.nextUrl.searchParams) : null

  if (listingQuery !== null) {
    const clean = request.nextUrl.clone()
    clean.search = listingQuery

    return NextResponse.redirect(clean)
  }

  // Archive articles: an unknown article or a non-canonical slug gets its status here, before the layout streams.
  const archive = pathname.startsWith('/archive/') ? await archiveRequest(pathname, isEditorialBrandKey(resolved)) : null

  if (archive?.action === 'redirect') {
    const canonical = request.nextUrl.clone()
    canonical.pathname = archive.path

    return NextResponse.redirect(canonical, 301)
  }

  // An Executive Summary that does not exist, checked the same way. In draft mode the page decides, so an editor can
  // preview an unpublished report's summary.
  const missingSummary =
    pathname.startsWith('/resource/') &&
    !request.cookies.has('__prerender_bypass') &&
    (await isMissingExecutiveSummary(pathname, resolved === 'clearview'))

  const url = request.nextUrl.clone()
  url.pathname =
    archive?.action === 'missing' || missingSummary
      ? `/sites/${resolved}/archive/missing`
      : pathname === '/sitemap.xml'
        ? `/sites/${resolved}/sitemap-index`
        : `/sites/${resolved}${pathname === '/' ? '' : pathname}`

  let response: NextResponse

  if (isEditorialBrandKey(resolved) && isLegacyArticlePath(pathname)) {
    // Legacy article URLs go to the redirect handler. The original path and query travel in a request header,
    // set here on every such request, so a client-sent value never reaches the handler.
    url.pathname = `/sites/${resolved}/legacy-article`

    const headers = new Headers(request.headers)
    headers.set(LEGACY_URL_HEADER, `${pathname}${request.nextUrl.search}`)
    response = NextResponse.rewrite(url, { request: { headers } })
  } else {
    response = NextResponse.rewrite(url)
  }

  response.headers.set('x-brand', resolved)

  return response
}

export const config = {
  // archive-media is rewritten to the archive Worker in next.config and must keep its path.
  // Dotted paths are skipped, so robots.txt, llms.txt, the sitemaps and the legacy article paths are listed on their own.
  matcher: [
    '/((?!api|studio|archive-media/|_next/static|_next/image|favicon.ico|.*\\..*).*)',
    // The internal prefix with a dotted last segment (/sites/{brand}/robots.txt), so the 404 above covers it too.
    '/sites/:path*',
    '/robots.txt',
    '/llms.txt',
    '/sitemap.xml',
    '/sitemap/:file',
    '/archive/sitemap/:file',
    '/article.php',
    '/article.php/:path*',
    '/html/article.php',
    '/html/article.php/:path*',
  ],
}
