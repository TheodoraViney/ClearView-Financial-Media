import { brandUrl, isEditorialBrandKey, type BrandKey } from '../brands'

import { isLegacyArticlePath, legacyEncodedQueryId, withoutLegacyPhpSuffix } from './legacy-redirects'
import { AWARDS_LISTING_PATH, CATEGORIES_PATH, EVENT_LISTING_PATHS, RESEARCH_LISTING_PATH } from './listing-paths'

/**
 * Legacy non-article URLs on the three editorial domains and where they redirect: section listings, static pages,
 * the home page, the old article and awards archives, and a few old forms. Legacy article URLs go through the
 * generated map in `legacy-redirects.ts`; print and share views of an article carry its id and end at the same
 * archive page. On ClearView Publishing, the old `/wealthawards/*.php` awards pages go to their event page.
 *
 * Pure: the redirect handler and `scripts/verify-legacy-pages.ts` compute targets from the same tables. Its imports
 * are relative and load in any runtime, as the legacy redirects Worker (`infra/legacy-redirects-worker`) bundles this
 * file too.
 * wealthbriefing.com served these under `/html/`, the other two at the root; both forms are accepted on every
 * editorial brand,
 * with or without a trailing slash, and with the Cloudflare marker (LEGACY_PHP_SUFFIX in `legacy-redirects.ts`).
 */

/** The legacy page scripts, `/{script}.php` and `/html/{script}.php`. The Worker's routes are listed from these. */
export const LEGACY_PAGE_SCRIPTS = [
  'section',
  'page',
  'index',
  'registernow',
  'register',
  'subscribe',
  'wealthtalk',
  'printarticle',
  'sharearticle',
  'wtawardsarchive',
  'guestarticlearchive',
  'wtexpertviewarchive',
  'sponsporedarchive',
  'archive_read',
  'login',
] as const

const LEGACY_PAGE_PATH = new RegExp(`^\\/(?:html\\/)?(${LEGACY_PAGE_SCRIPTS.join('|')})\\.php\\/?$`)

type LegacyScript = (typeof LEGACY_PAGE_SCRIPTS)[number]

const LEGACY_ID = /^[1-9]\d{0,8}$/

const HOME_PATH = '/'

function legacyScript(pathname: string): LegacyScript | null {
  return (LEGACY_PAGE_PATH.exec(withoutLegacyPhpSuffix(pathname))?.[1] as LegacyScript | undefined) ?? null
}

/** ClearView Publishing's old awards pages, `/wealthawards/{file}.php`, also with the Cloudflare marker. */
const WEALTH_AWARDS_PATH = /^\/wealthawards\/([^/]+\.php)\/?$/

/** The file name of a `/wealthawards/` page, percent-decoded and lowercased, else null. */
function wealthAwardsFile(pathname: string): string | null {
  const file = WEALTH_AWARDS_PATH.exec(withoutLegacyPhpSuffix(pathname))?.[1]

  if (!file) {
    return null
  }

  try {
    return decodeURIComponent(file).toLowerCase()
  } catch {
    return file.toLowerCase()
  }
}

/**
 * `/wealthawards/{file}.php` on ClearView Publishing, keyed by wealthAwardsFile, and the slug of the event page each
 * one redirects to, as the old WordPress did.
 */
const WEALTH_AWARDS_EVENTS: Record<string, string> = {
  'hongkong2014.php': 'wealthbriefingasia-hong-kong-awards-2014',
  'wb europe awards 2014 judges.php': 'wealthbriefing-european-awards-2014',
  'switzerland2014.php': 'wealthbriefing-switzerland-liechtenstein-awards-2014',
  'fwr awards 2014 judges.php': 'family-wealth-report-awards-2014',
  'fwr2014.php': 'family-wealth-report-awards-2014',
  'singapore2013.php': 'wealthbriefingasia-singapore-awards-2014',
  'wb dubai awards 2014 judges.php': 'wealthbriefing-gcc-region-awards-2014',
}

/**
 * Whether the proxy sends the path to the legacy redirect handler on this brand: the editorial legacy pages on the
 * editorial brands, `/wealthawards/*.php` on ClearView Publishing. Keep in step with the proxy matcher.
 */
export function isLegacyPagePath(pathname: string, brand: BrandKey): boolean {
  return brand === 'clearview' ? wealthAwardsFile(pathname) !== null : legacyScript(pathname) !== null
}

/**
 * Whether a path on this brand goes to the legacy redirect handler: a legacy article path on an editorial brand, or
 * one of the legacy pages above. The proxy's legacy branch, shared with the legacy redirects Worker.
 */
export function isLegacyRedirectPath(pathname: string, brand: BrandKey): boolean {
  return (isEditorialBrandKey(brand) && isLegacyArticlePath(pathname)) || isLegacyPagePath(pathname, brand)
}

/**
 * The article id of a legacy print or share view (`printarticle.php?id=N`, `sharearticle.php?id=N`, or that query
 * encoded as a whole, legacyEncodedQueryId), else null.
 */
export function legacyPrintArticleId(pathname: string, searchParams: URLSearchParams): number | null {
  const script = legacyScript(pathname)

  if (script !== 'printarticle' && script !== 'sharearticle') {
    return null
  }

  const id = searchParams.get('id')?.trim()

  return id && LEGACY_ID.test(id) ? Number(id) : legacyEncodedQueryId(searchParams)
}

/** A query value as the legacy site compared it: decoded, `+` as a space, trimmed, case and repeated spaces ignored. */
export function normalizeLegacyValue(value: string | null | undefined): string {
  return (value ?? '').replace(/\+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
}

/*
 * Section listings that live on ClearView Publishing, keyed by normalized value. Every other section goes to the plain
 * Categories list: a filtered list is noindex, and a redirect target must be indexable.
 */
/** `section.php?category=...`. */
const SECTION_CATEGORIES: Record<string, string> = {
  awards: AWARDS_LISTING_PATH,
  reports: RESEARCH_LISTING_PATH,
  'white papers': RESEARCH_LISTING_PATH,
  research: RESEARCH_LISTING_PATH,
}

/** `section.php?type=...`. */
const SECTION_TYPES: Record<string, string> = {
  event: EVENT_LISTING_PATHS.summit,
  'equity research': RESEARCH_LISTING_PATH,
  'wealth research': RESEARCH_LISTING_PATH,
}

/**
 * `page.php?p=...`, keyed by normalized value; an unknown page goes home. Overview, editorial and disclaimer have no
 * page of their own and land on the nearest one.
 */
const STATIC_PAGES: Record<string, string> = {
  contact: '/contact',
  termsandconditions: '/terms-conditions',
  privacypolicy: '/privacy-policy',
  advertise: '/sponsorship',
  overview: '/sponsorship',
  editorial: '/contact',
  disclaimer: '/terms-conditions',
}

function sectionTarget(searchParams: URLSearchParams): string {
  const type = normalizeLegacyValue(searchParams.get('type'))
  const clearview = type ? SECTION_TYPES[type] : SECTION_CATEGORIES[normalizeLegacyValue(searchParams.get('category'))]

  return clearview ? brandUrl('clearview', clearview) : CATEGORIES_PATH
}

/**
 * Where a legacy non-article URL on `brand` redirects: a path on the brand's own host, or an absolute URL on ClearView
 * Publishing. Null for a path that is not one of these legacy pages on that brand, for an unknown `/wealthawards/`
 * page, and for print and share views, which need the archive record (see legacyPrintArticleId).
 */
export function resolveLegacyPage(
  pathname: string,
  searchParams: URLSearchParams,
  brand: BrandKey,
): { path: string } | null {
  if (brand === 'clearview') {
    const file = wealthAwardsFile(pathname)
    const slug = file !== null && Object.hasOwn(WEALTH_AWARDS_EVENTS, file) ? WEALTH_AWARDS_EVENTS[file] : undefined

    return slug ? { path: brandUrl('clearview', `/events/${slug}`) } : null
  }

  switch (legacyScript(pathname)) {
    case 'section':
      return { path: sectionTarget(searchParams) }
    case 'page':
      return { path: STATIC_PAGES[normalizeLegacyValue(searchParams.get('p'))] ?? HOME_PATH }
    case 'index':
    case 'register':
    case 'registernow':
    // No query parameter opens the subscribe pop-up, so the old subscribe page goes home, where the header has it.
    case 'subscribe':
    // There are no reader accounts any more.
    case 'login':
      return { path: HOME_PATH }
    case 'wealthtalk':
    // The old article archives by kind (guest articles, expert views, sponsored, the reading archive) have no list of
    // their own; the Categories list holds every article.
    case 'guestarticlearchive':
    case 'wtexpertviewarchive':
    // Sic: the legacy file name.
    case 'sponsporedarchive':
    case 'archive_read':
      return { path: CATEGORIES_PATH }
    // The old awards archive: ClearView Publishing's awards listing, as `section.php?category=awards`.
    case 'wtawardsarchive':
      return { path: brandUrl('clearview', AWARDS_LISTING_PATH) }
    default:
      return null
  }
}
