import { brandPath, isBrandKey, resolveBrandFromHost, type BrandKey } from '@/brands'

import { resolveHref, type ResolvableLink } from './links'

/**
 * Redirects editors manage in Sanity (`redirect` documents), the pure part: the path rule shared by Studio validation,
 * the proxy lookup and the sitemap, and the build of the lookup map. The proxy loads the documents in
 * `src/sanity/redirect-route.ts`.
 */

/** Redirect chains are flattened up to this many hops; a longer chain, or a loop, is dropped. */
export const MAX_REDIRECT_HOPS = 5

/**
 * A path in the form redirect sources are stored and matched in: percent-decoded, NFC, lowercase, without trailing
 * slashes (except the root). The query and fragment are not part of it. A malformed escape stays as it is.
 */
export function normalizeRedirectPath(path: string): string {
  const bare = path.split(/[?#]/, 1)[0]
  let decoded: string

  try {
    decoded = decodeURIComponent(bare)
  } catch {
    decoded = bare
  }

  const lower = decoded.normalize('NFC').toLowerCase()
  const trimmed = lower.replace(/\/+$/, '')

  return trimmed === '' ? '/' : trimmed
}

// Prefixes the proxy never sees or answers before the redirect lookup (its matcher and the internal 404s), and the
// archive, whose paths have their own canonical rule. Matched on the start of the path, as the proxy matcher does.
const RESERVED_PREFIXES = ['/studio', '/api', '/_next', '/archive-media/']
const RESERVED_SEGMENTS = ['/sites', '/sitemap-index', '/legacy-article', '/archive']

/**
 * Why a source path cannot be stored as it is, or null when it is a valid normalised source. The message tells the
 * editor the expected form instead of rewriting the value.
 */
export function redirectSourceProblem(source: string): string | null {
  if (/[\u0000-\u001F\u007F]/.test(source) || source !== source.trim()) {
    return 'Remove the spaces or line breaks around the path'
  }

  if (!source.startsWith('/') || source.startsWith('//') || source.startsWith('/\\')) {
    return 'Start with a single /, for example /old-page'
  }

  if (/[?#]/.test(source)) {
    return 'Leave out the ? query and the # part: a redirect matches the path only'
  }

  if (source.includes('//')) {
    return 'Remove the empty segment (//)'
  }

  if (source === '/') {
    return 'The home page cannot be redirected'
  }

  const lower = source.toLowerCase()

  if (
    RESERVED_PREFIXES.some((prefix) => lower.startsWith(prefix)) ||
    RESERVED_SEGMENTS.some((segment) => lower === segment || lower.startsWith(`${segment}/`))
  ) {
    return '/archive and paths under /studio, /api, /sites, /_next, /archive/ and /archive-media/ cannot be redirected'
  }

  if (source.includes('.')) {
    return 'Paths with a dot are served as files and cannot be redirected'
  }

  const normalized = normalizeRedirectPath(source)

  return normalized === source
    ? null
    : `Use the normalised form ${normalized} (lowercase, no %-escapes, no trailing /)`
}

/**
 * Where a redirect leads for one brand: a path on a brand's own site, or an outside address. `search` is the
 * target's own query, including the `?`, or empty.
 */
export type RedirectTarget =
  | { kind: 'site'; brand: BrandKey; path: string; search: string }
  | { kind: 'external'; url: string }

const HTTPS_URL = /^https:\/\/[^/\\]/i

// "//host" and "/\host" leave the site, as in src/lib/links.ts.
const SITE_PATH = /^\/(?![/\\])/

/**
 * Why a resolved destination href cannot be a redirect target, or null. Only `https://` or a single-`/` path: no
 * mailto, tel, http or protocol-relative address.
 */
export function redirectDestinationProblem(href: string): string | null {
  if (/[\u0000-\u001F\u007F\s]/.test(href)) {
    return 'Remove the spaces or line breaks from the address'
  }

  if (!SITE_PATH.test(href) && !HTTPS_URL.test(href)) {
    return 'Use https://… or a path on this site starting with a single /'
  }

  // Dot segments collapse when the URL is parsed: "/a/..//host" becomes "//host", which leaves the site.
  if (SITE_PATH.test(href) && !SITE_PATH.test(new URL(href, 'https://site.invalid').pathname)) {
    return 'Remove the ../ or the empty segment (//) from the path'
  }

  return null
}

/**
 * The target of a destination link for a redirect on `brand`, or null when the link has no address there (an
 * unpublished document, a taxonomy link on ClearView) or is not an allowed redirect target. An https address on one of
 * the brand hosts counts as that brand's site, so chains through it are followed; it keeps its own origin.
 */
export function redirectTarget(link: ResolvableLink | null | undefined, brand: BrandKey): RedirectTarget | null {
  // A typed address must pass the redirect rule itself; resolveHref alone also allows mailto, tel and http.
  if (link?.kind === 'external' && redirectDestinationProblem(link.external?.trim() ?? '')) {
    return null
  }

  const href = resolveHref(link, brand)

  if (!href) {
    return null
  }

  let url: URL

  try {
    url = new URL(href, 'https://site.invalid')
  } catch {
    return null
  }

  if (SITE_PATH.test(href)) {
    // Checked again after parsing: dot segments can turn the path into "//host".
    return SITE_PATH.test(url.pathname) ? { kind: 'site', brand, path: url.pathname, search: url.search } : null
  }

  // A document or listing on another brand: resolveHref built it on that brand's origin (brandOrigin), so the Location
  // is rebuilt from the brand and follows the environment. A typed address keeps the origin the editor wrote.
  const other = link?.kind === 'external' ? null : resolveBrandFromHost(url.host)

  if (other) {
    return SITE_PATH.test(url.pathname) ? { kind: 'site', brand: other, path: url.pathname, search: url.search } : null
  }

  return { kind: 'external', url: url.href }
}

/** Map key of a source on one brand. */
export const redirectKey = (brand: BrandKey, path: string): string => `${brand} ${path}`

/**
 * The brand site and path a target leads to, or null for an address outside the brand sites. A typed https address on
 * a brand host counts as that brand's site.
 */
export function targetSite(target: RedirectTarget): { brand: BrandKey; path: string } | null {
  if (target.kind === 'site') {
    return { brand: target.brand, path: target.path }
  }

  let url: URL

  try {
    url = new URL(target.url)
  } catch {
    return null
  }

  const brand = resolveBrandFromHost(url.host)

  return brand ? { brand, path: url.pathname } : null
}

/** The brand and normalised path a target leads to, for following chains, or null for an outside address. */
function targetKey(target: RedirectTarget): string | null {
  const site = targetSite(target)

  return site ? redirectKey(site.brand, normalizeRedirectPath(site.path)) : null
}

/** A redirect document as REDIRECTS_QUERY returns it. */
export type RedirectDocument = {
  _id: string
  source?: string | null
  brands?: (string | null)[] | null
  permanent?: boolean | null
  destination?: ResolvableLink | null
}

/** One entry of the lookup map: the final target after chains are flattened, and the status to answer with. */
export type RedirectEntry = { id: string; target: RedirectTarget; status: 301 | 302 }

export type RedirectMap = Map<string, RedirectEntry>

/**
 * The lookup map, keyed by brand and normalised source. Skipped with a warning: invalid sources, destinations with no
 * address (an unpublished document) and duplicates (the first wins). Chains are flattened to their final target, up to
 * MAX_REDIRECT_HOPS; loops and longer chains are dropped with a warning. A chain answers 302 if any hop is temporary.
 */
export function buildRedirectMap(
  documents: readonly RedirectDocument[],
  warn: (message: string) => void = console.warn,
): RedirectMap {
  const direct: RedirectMap = new Map()

  for (const document of documents) {
    const source = document.source ?? ''

    if (redirectSourceProblem(source)) {
      warn(`[redirects] ${document._id}: invalid source "${source}", skipped`)
      continue
    }

    for (const brand of document.brands ?? []) {
      if (!brand || !isBrandKey(brand)) {
        continue
      }

      const target = redirectTarget(document.destination, brand)

      if (!target) {
        warn(`[redirects] ${document._id}: no destination on ${brand} (unpublished or not allowed), skipped`)
        continue
      }

      const key = redirectKey(brand, source)

      if (direct.has(key)) {
        warn(`[redirects] ${document._id}: ${source} on ${brand} is already redirected by ${direct.get(key)?.id}, skipped`)
        continue
      }

      direct.set(key, { id: document._id, target, status: document.permanent === false ? 302 : 301 })
    }
  }

  const flat: RedirectMap = new Map()

  for (const [key, entry] of direct) {
    let current = entry
    let status = entry.status
    const seen = new Set([key])
    let hops = 0
    let dropped: string | null = null

    for (;;) {
      const next = targetKey(current.target)
      const following = next ? direct.get(next) : undefined

      if (!next || !following) {
        break
      }

      if (seen.has(next)) {
        dropped = 'loops back on itself'
        break
      }

      hops += 1

      if (hops >= MAX_REDIRECT_HOPS) {
        dropped = `chains more than ${MAX_REDIRECT_HOPS} redirects`
        break
      }

      seen.add(next)
      current = following
      status = following.status === 302 ? 302 : status
    }

    if (dropped) {
      warn(`[redirects] ${entry.id}: ${key} ${dropped}, skipped`)
      continue
    }

    flat.set(key, { id: entry.id, target: current.target, status })
  }

  return flat
}

/**
 * The absolute Location for a matched redirect. A target on the request's own brand stays on the request origin; a
 * target on another brand goes to that brand's origin (`brandOrigin`); an outside address is used as it is. A path on a
 * brand site takes that brand's form (brandPath). The request's query is carried over when the target has none of its own.
 */
export function redirectLocation(
  target: RedirectTarget,
  request: { brand: BrandKey; origin: string; search: string },
  originOf: (brand: BrandKey) => string,
): string {
  if (target.kind === 'external') {
    const url = new URL(target.url)
    const brand = resolveBrandFromHost(url.host)

    // A typed address on a brand host takes that brand's form (brandPath), so it needs no second hop.
    if (brand) {
      url.pathname = brandPath(brand, url.pathname)
    }

    if (!url.search && request.search) {
      url.search = request.search
    }

    return url.href
  }

  const origin = target.brand === request.brand ? request.origin : originOf(target.brand)
  // Set as the pathname, not resolved against the origin, so a path like "//host" can never change the host.
  const url = new URL(origin)

  // In the target brand's form (brandPath): ClearView's paths end in `/`, so the redirect takes one hop.
  url.pathname = brandPath(target.brand, target.path)
  url.search = target.search || request.search

  return url.href
}
