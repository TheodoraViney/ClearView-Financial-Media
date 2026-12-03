import { brandOrigin } from '@/brands'

import { CATEGORIES_PATH } from './categories'
import { withoutLegacyPhpSuffix } from './legacy-redirects'
import { AWARDS_LISTING_PATH, EVENT_LISTING_PATHS, RESEARCH_LISTING_PATH } from './links'

/**
 * Legacy non-article URLs on the three editorial domains and where they redirect: section listings, static pages,
 * the home page and a few old forms. Legacy article URLs go through the generated map in `legacy-redirects.ts`;
 * print and share views of an article carry its id and end at the same archive page.
 *
 * Pure: the redirect handler and `scripts/verify-legacy-pages.ts` compute targets from the same tables.
 * wealthbriefing.com served these under `/html/`, the other two at the root; both forms are accepted on every brand,
 * with or without a trailing slash, and with the Cloudflare marker (LEGACY_PHP_SUFFIX in `legacy-redirects.ts`).
 */

const LEGACY_PAGE_PATH =
  /^\/(?:html\/)?(section|page|index|registernow|register|subscribe|wealthtalk|printarticle|sharearticle)\.php\/?$/

type LegacyScript = 'section' | 'page' | 'index' | 'registernow' | 'register' | 'subscribe' | 'wealthtalk' | 'printarticle' | 'sharearticle'

const LEGACY_ID = /^[1-9]\d{0,8}$/

const HOME_PATH = '/'

function legacyScript(pathname: string): LegacyScript | null {
  return (LEGACY_PAGE_PATH.exec(withoutLegacyPhpSuffix(pathname))?.[1] as LegacyScript | undefined) ?? null
}

/** Whether the proxy sends the path to the legacy redirect handler. Keep in step with the proxy matcher. */
export function isLegacyPagePath(pathname: string): boolean {
  return legacyScript(pathname) !== null
}

/** The article id of a legacy print or share view (`printarticle.php?id=N`, `sharearticle.php?id=N`), else null. */
export function legacyPrintArticleId(pathname: string, searchParams: URLSearchParams): number | null {
  const script = legacyScript(pathname)
  const id = searchParams.get('id')?.trim()

  return (script === 'printarticle' || script === 'sharearticle') && id && LEGACY_ID.test(id) ? Number(id) : null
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

  return clearview ? `${brandOrigin('clearview')}${clearview}` : CATEGORIES_PATH
}

/**
 * Where a legacy non-article URL redirects: a path on the brand's own host, or an absolute URL on ClearView
 * Publishing. Null for a path that is not one of these legacy pages, and for print and share views, which need the
 * archive record (see legacyPrintArticleId).
 */
export function resolveLegacyPage(pathname: string, searchParams: URLSearchParams): { path: string } | null {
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
      return { path: HOME_PATH }
    case 'wealthtalk':
      return { path: CATEGORIES_PATH }
    default:
      return null
  }
}
