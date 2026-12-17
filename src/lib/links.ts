import { stegaClean } from '@sanity/client/stega'

import { brandPath, brandUrl, isBrandKey, isEditorialBrandKey, resolveBrandFromHost, type BrandKey } from '@/brands'

import { CATEGORIES_PATH } from './categories'
import { companyProfilePath } from './company-engagement'
import { SANITY_FILES_PATH, siteFileHref } from './sanity-files'

/** Slug that marks a brand's home page. The GROQ queries match the same literal. */
export const HOME_PAGE_SLUG = 'home'

/**
 * An in-page anchor id, e.g. the id a form block sets so buttons can scroll to it. Lowercase letters, digits and
 * hyphens, starting with a letter. Studio checks `#id` links against it (linkField `allowAnchor`).
 */
export const ANCHOR_ID = /^[a-z][a-z0-9-]*$/

/** Document types an internal link may reference. */
export const LINKABLE_TYPES = [
  'page',
  'post',
  'conferenceEvent',
  'awardsProgramme',
  'resource',
  'category',
  'topic',
  'region',
] as const

// Browsers strip tabs and newlines from URLs before parsing them, so "/\t/evil.com" becomes "//evil.com".
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F]/

const ABSOLUTE_PREFIXES = /^(https?:\/\/|mailto:|tel:)/i

// A single leading slash. "//host" and "/\host" are protocol-relative in browsers and leave the site.
const SITE_RELATIVE = /^\/(?![/\\])/

/**
 * The link target rule shared by Studio validation and the runtime guard:
 * `http://`, `https://`, `mailto:`, `tel:`, or a site-relative path starting
 * with a single `/`. Everything else, `javascript:` and `//host` included, is
 * rejected.
 */
export function isAllowedLinkTarget(value: string): boolean {
  if (CONTROL_CHARACTERS.test(value)) {
    return false
  }

  return SITE_RELATIVE.test(value) || ABSOLUTE_PREFIXES.test(value)
}

/**
 * Runtime allowlist for any CMS-authored href. Studio validation is not a
 * guard: the Content API accepts writes that never ran it. Also allows an
 * in-page `#anchor`. Returns null when the value must not be rendered.
 */
export function safeHref(value: string | null | undefined): string | null {
  // The type guard is for values that never passed TypeScript: a Portable Text mark's `href` is untyped.
  if (!value || typeof value !== 'string') {
    return null
  }

  const href = stegaClean(value).trim()

  if (href.startsWith('#') && !CONTROL_CHARACTERS.test(href)) {
    return href
  }

  return isAllowedLinkTarget(href) ? href : null
}

/**
 * A research report's download target, on the report page and in the highlights promo: the download URL or form
 * first, the uploaded PDF only without one. Every report has its PDF uploaded today; the URL field stays.
 */
export function researchDownloadHref(report: {
  downloadUrl?: string | null
  downloadFileUrl?: string | null
}): string | null {
  return siteFileHref(safeHref(report.downloadUrl) ?? safeHref(report.downloadFileUrl))
}

/** The shape the LINK GROQ fragment returns. */
export type ResolvableLink = {
  kind?: string | null
  external?: string | null
  hub?: string | null
  internal?: {
    _type: string
    slug?: string | null
    brand?: string | null
    brands?: string[] | null
  } | null
}

function pathFor(slug: string, prefix = ''): string {
  return `${prefix}/${encodeURIComponent(slug)}`
}

/**
 * Absolute URL of a post on a brand's own origin (`brandUrl`), for places with no current host such as emails.
 * Same `/posts/{slug}` path as resolveHref builds.
 */
export function absolutePostUrl(brand: BrandKey, slug: string): string {
  return brandUrl(brand, pathFor(stegaClean(slug), '/posts'))
}

/**
 * A typed link address in the form its brand addresses it (brandPath): a site path in the current brand's form, an
 * https address on a brand host in that brand's form. Anything else is returned as it is.
 */
function typedHref(href: string, currentBrand: BrandKey): string {
  if (href.startsWith('/')) {
    return brandPath(currentBrand, href)
  }

  if (!/^https:\/\//i.test(href)) {
    return href
  }

  try {
    const url = new URL(href)
    const brand = resolveBrandFromHost(url.host)

    return brand ? `${url.origin}${brandPath(brand, `${url.pathname}${url.search}${url.hash}`)}` : href
  } catch {
    return href
  }
}

/**
 * Turns a link field into an href for the brand being rendered.
 *
 * Content on another brand resolves to an absolute URL on that brand's origin,
 * because every query filters by the brand of the current host and a relative
 * path would 404. Returns null when the target has no route; callers then
 * render no link.
 */
export function resolveHref(
  link: ResolvableLink | null | undefined,
  currentBrand: BrandKey,
): string | null {
  if (!link) {
    return null
  }

  const kind = stegaClean(link.kind)

  if (kind === 'external') {
    // A pasted Sanity file address is served from the site's own /files/ path, like an uploaded file.
    const href = siteFileHref(safeHref(link.external))

    return href && (href.startsWith(`${SANITY_FILES_PATH}/`) ? href : typedHref(href, currentBrand))
  }

  if (kind === 'hub') {
    return hubHref(link.hub, currentBrand)
  }

  const target = link.internal
  const slug = stegaClean(target?.slug)

  if (!target || !slug) {
    return null
  }

  switch (target._type) {
    case 'page': {
      const brand = stegaClean(target.brand)

      if (!brand || !isBrandKey(brand)) {
        return null
      }

      const path = slug === HOME_PAGE_SLUG ? '/' : pathFor(slug)

      return brand === currentBrand ? brandPath(brand, path) : brandUrl(brand, path)
    }
    case 'post': {
      const brands = (target.brands ?? []).map((brand) => stegaClean(brand))
      const path = pathFor(slug, '/posts')

      if (brands.includes(currentBrand)) {
        return brandPath(currentBrand, path)
      }

      const home = brands.find(isBrandKey)

      return home ? brandUrl(home, path) : null
    }
    case 'conferenceEvent':
    case 'awardsProgramme':
    case 'resource':
      return sharedRecordHref(target._type, slug, currentBrand)
    case 'category':
    case 'topic':
    case 'region':
      // The articles list filtered by the entry. Taxonomy is shared, the list lives on each editorial brand: ClearView
      // has none, so the link renders nothing there.
      return isEditorialBrandKey(currentBrand)
        ? `${CATEGORIES_PATH}?${target._type}=${encodeURIComponent(slug)}`
        : null
    default:
      return null
  }
}

/** Shared group records with a public URL, and the path prefix each one lives under. */
const SHARED_RECORD_PREFIXES = {
  awardsProgramme: '/events',
  conferenceEvent: '/events',
  resource: '/resource',
} as const

type SharedRecordType = keyof typeof SHARED_RECORD_PREFIXES

const isSharedRecordType = (type: string): type is SharedRecordType =>
  Object.hasOwn(SHARED_RECORD_PREFIXES, type)

/**
 * Href of a shared group record: awards editions and conference events at
 * `/events/{slug}`, resources at `/resource/{slug}`. Companies sit under the
 * Company Engagement page's own slug: companyHref. The slugs were migrated
 * from WordPress unchanged. These records are served on ClearView Publishing,
 * so the path is relative on the ClearView host and absolute to the ClearView
 * origin on every other brand host.
 *
 * The detail pages for these types are not built yet. The links point at the
 * final URLs on purpose and 404 until those routes exist.
 *
 * With the trailing slash, as the WordPress URLs had it (brandPath): the
 * proxy answers `/events/{slug}` with a 301 to `/events/{slug}/`.
 */
export function sharedRecordHref(
  type: string | null | undefined,
  slug: string | null | undefined,
  currentBrand: BrandKey,
): string | null {
  const cleanType = stegaClean(type)
  const cleanSlug = stegaClean(slug)?.trim()

  if (!cleanType || !cleanSlug || !isSharedRecordType(cleanType)) {
    return null
  }

  return clearviewHref(pathFor(cleanSlug, SHARED_RECORD_PREFIXES[cleanType]), currentBrand)
}

/**
 * Href of a company profile (a sponsored post's "Company Profile", a directory card, a winner): `/{engagement}/{company}`,
 * under the Company Engagement page's current slug (`engagementSlug`, read from its document by the caller's query or
 * fetchCompanyEngagementSlug). Shared record rules as `sharedRecordHref`. Null without either slug.
 */
export function companyHref(
  engagementSlug: string | null | undefined,
  companySlug: string | null | undefined,
  currentBrand: BrandKey,
): string | null {
  const path = companyProfilePath(stegaClean(engagementSlug), stegaClean(companySlug))

  return path ? clearviewHref(path, currentBrand) : null
}

/**
 * A ClearView path as a link from `currentBrand`: relative on the ClearView host, absolute to the ClearView origin on
 * every other brand host, in ClearView's form (brandPath, with the trailing slash).
 */
export function clearviewHref(path: string, currentBrand: BrandKey): string {
  return currentBrand === 'clearview' ? brandPath('clearview', path) : brandUrl('clearview', path)
}

/**
 * The ClearView awards listing, a legacy clearviewpublishing.com path kept as it is (`/events-category/awards`). The
 * award category page's breadcrumb links here.
 */
export const AWARDS_LISTING_PATH = '/events-category/awards'

/**
 * The ClearView conference event listings by event type, legacy clearviewpublishing.com paths kept as they are
 * (`/events-category/{summits,briefings,webinar}`). The event page's breadcrumb links to its type's listing. All
 * three open the Events tab of the shared listings page, which lists every conference event whatever its type.
 */
export const EVENT_LISTING_PATHS = {
  summit: '/events-category/summits',
  briefing: '/events-category/briefings',
  webinar: '/events-category/webinar',
} as const

/**
 * The ClearView research listing, a legacy clearviewpublishing.com path kept as it is (`/resource-categories/research`):
 * the Research tab of the shared listings page.
 */
export const RESEARCH_LISTING_PATH = '/resource-categories/research'

/**
 * The editorial brands' former Research page. Research reports live on ClearView only, so the proxy redirects this
 * path, and every path under it, to RESEARCH_LISTING_PATH on the ClearView origin (brandOrigin).
 */
export const FORMER_RESEARCH_PATH = '/research'

/**
 * Bare `/resource`, the reports' own prefix: a legacy clearviewpublishing.com URL in the redirect baseline. It shows
 * the same Research tab, its canonical pointing at RESEARCH_LISTING_PATH, as /events-category/briefings does at summits.
 */
export const RESEARCH_PREFIX_LISTING_PATH = '/resource'

export type EventType = keyof typeof EVENT_LISTING_PATHS

/**
 * The ClearView sections a link can point at with the "All awards, events or research" link type (linkField kind `hub`), in the
 * order Studio lists them. Events opens the summits listing, the Events tab that lists every conference event.
 */
export const LINK_HUBS = [
  { value: 'awards', title: 'Awards', path: AWARDS_LISTING_PATH },
  { value: 'events', title: 'Events', path: EVENT_LISTING_PATHS.summit },
  { value: 'research', title: 'Research', path: RESEARCH_LISTING_PATH },
] as const

export type LinkHub = (typeof LINK_HUBS)[number]['value']

/**
 * Href of a ClearView section link. Shared record rules as `sharedRecordHref`: relative on the ClearView host,
 * absolute to the ClearView origin on every other brand host. Null for an unknown or empty value.
 */
export function hubHref(hub: string | null | undefined, currentBrand: BrandKey): string | null {
  const value = stegaClean(hub)
  const path = LINK_HUBS.find((candidate) => candidate.value === value)?.path

  return path ? clearviewHref(path, currentBrand) : null
}

export const isEventType = (value: unknown): value is EventType =>
  typeof value === 'string' && Object.hasOwn(EVENT_LISTING_PATHS, value)

/**
 * Href of an award category page: `/awards/{programme}/{category}`, the category as awarded by one evergreen
 * programme (awardsProgrammeGroup). Shared record rules as `sharedRecordHref`: relative on the ClearView host,
 * absolute to the ClearView origin on every other brand host, with the trailing slash. Null without both slugs.
 */
export function awardCategoryHref(
  programmeSlug: string | null | undefined,
  categorySlug: string | null | undefined,
  currentBrand: BrandKey,
): string | null {
  const programme = stegaClean(programmeSlug)?.trim()
  const category = stegaClean(categorySlug)?.trim()

  if (!programme || !category) {
    return null
  }

  return clearviewHref(`${pathFor(programme, '/awards')}${pathFor(category)}`, currentBrand)
}

/**
 * Href of an Acclaim magazine: the record's uploaded PDF, opened in a new tab. There is no Acclaim page on the site;
 * the legacy `/acclaim/{slug}/` addresses redirect to the programme page (docs/migration-baseline.md). Null unless
 * `safeHref` allows it.
 */
export function acclaimHref(link: string | null | undefined): string | null {
  return siteFileHref(safeHref(link))
}
