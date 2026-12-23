export const BRAND_KEYS = [
  'wealthbriefing',
  'wealthbriefingasia',
  'familywealthreport',
  'clearview',
] as const

export type BrandKey = (typeof BRAND_KEYS)[number]

export const EDITORIAL_BRAND_KEYS = BRAND_KEYS.filter(
  (key) => key !== 'clearview',
) as Exclude<BrandKey, 'clearview'>[]

export type EditorialBrandKey = (typeof EDITORIAL_BRAND_KEYS)[number]

export const brandDocumentId = (key: BrandKey): string => `brand-${key}`

/** Id of a brand's header document. One per brand, so each brand's menu can differ. */
export const headerDocumentId = (key: BrandKey): string => `header-${key}`

/** ClearView has the group header; the editorial brands each have a publication header. */
export type HeaderType = 'clearviewHeader' | 'publicationHeader'

/** Id of a brand's footer document. One per brand, so each brand's footer can differ. */
export const footerDocumentId = (key: BrandKey): string => `footer-${key}`

/** ClearView has the group footer; the editorial brands each have a publication footer. */
export type FooterType = 'clearviewFooter' | 'publicationFooter'

/** Id of an editorial brand's "Most read" list. ClearView carries no articles, so it has none. */
export const mostReadDocumentId = (key: EditorialBrandKey): string => `most-read-${key}`

/** Id of an editorial brand's "Article page" document: the article template's labels. */
export const articlePageDocumentId = (key: EditorialBrandKey): string => `article-page-${key}`

/** Id of an editorial brand's Categories page (the articles list): the page document with the slug "categories". */
export const categoriesPageDocumentId = (key: EditorialBrandKey): string => `page-categories-${key}`

/** Id of a brand's "Search page" document: the search results page's copy. One per brand, ClearView included. */
export const searchPageDocumentId = (key: BrandKey): string => `search-page-${key}`

/** Id of a brand's subscribe pop-up document: its copy and interests. One per brand, ClearView included. */
export const subscribeModalDocumentId = (key: BrandKey): string => `subscribe-modal-${key}`

/** Id of the one "Award category page" document: the award category template's labels. ClearView only. */
export const AWARD_CATEGORY_PAGE_ID = 'award-category-page'

/**
 * Id of the one "Awards page texts" document: the awards programme template's labels, and the edition status
 * labels the award category page sidebar shares. ClearView only.
 */
export const AWARDS_PROGRAMME_PAGE_ID = 'awards-programme-page'

/** Id of the one "Event page texts" document: the conference event template's labels. ClearView only. */
export const EVENT_PAGE_ID = 'event-page'

/**
 * Id of the one "Resource page texts" document: the labels of the research report page. ClearView only.
 */
export const RESEARCH_REPORT_PAGE_ID = 'research-report-page'

/** Id of the one "Company page texts" document: the company profile template's labels. ClearView only. */
export const PARTNER_PROFILE_PAGE_ID = 'partner-profile-page'

/** Id of the one "404 page" document, shared by every brand: the not-found page's texts. */
export const NOT_FOUND_PAGE_ID = 'not-found-page'

/** Id of the one "Editorial Board" document, shared by every brand: the board's members by region. */
export const EDITORIAL_BOARD_ID = 'editorial-board'

/** Id of the one subscribe form settings document, shared by every brand: the Brevo list and confirmation email. */
export const SUBSCRIBE_FORM_SETTINGS_ID = 'subscribe-form-settings'

/**
 * Id of the one signup notifications document: the team's addresses for new-signup emails. The one deliberate
 * dotted id: the public dataset API cannot read it, so the server reads it with the read token.
 */
export const SIGNUP_NOTIFICATION_SETTINGS_ID = 'settings.signup-notifications'

export function isBrandKey(value: string): value is BrandKey {
  return (BRAND_KEYS as readonly string[]).includes(value)
}

/**
 * The brand whose host is canonical for an archived article: the first known brand among its publications, else
 * `fallback`, the brand rendering it. Shared by archiveCanonicalUrl and the legacy redirect map build
 * (scripts/archive/redirects.mjs loads this file directly with Node, so it stays free of imports).
 */
export function canonicalBrand(publications: readonly string[], fallback: BrandKey): BrandKey {
  return publications.find(isBrandKey) ?? fallback
}

/** True for the three publications, which carry posts and send a newsletter; false for ClearView. */
export function isEditorialBrandKey(value: string): value is EditorialBrandKey {
  return (EDITORIAL_BRAND_KEYS as readonly string[]).includes(value)
}

/**
 * Brand colour tokens, as in the design. The single source for the site (inlined by the brand shell) and the
 * newsletter email; the Studio shows them read-only. Other colour tokens stay in globals.css.
 */
export interface BrandColors {
  accent: string
  accentHover: string
  accentSubtle: string
  focus: string
  surfaceHover: string
}

interface BrandDefaults {
  title: string
  /** The bare domain, without `www`: the brand's name for it, as in the newsletter footer. */
  domain: string
  /**
   * The production primary host, as on the legacy sites: `www` for the three publications, the apex for ClearView.
   * The other host redirects to it (see docs/infrastructure.md).
   */
  host: string
  region: 'uk' | 'asia' | 'us' | 'global'
  colors: BrandColors
  stagingHost: string
  /** The brand's site id in CookieYes, from the script address in CookieYes → Installation. */
  cookieYesId: string
  /** The CookieYes id of the brand's staging site (Staging mode), loaded instead on `stagingHost`. */
  stagingCookieYesId: string
  /** The brand's Google Tag Manager container, owned by the client. Loaded only when `NEXT_PUBLIC_GTM_ENABLED=true`. */
  gtmId: string
  /** Schema type of this brand's header document. */
  headerType: HeaderType
  /** Schema type of this brand's footer document. */
  footerType: FooterType
  /**
   * Home lists whose items show no meta line under the title, as this brand's design: the sidebar and Explore
   * awards and research items, and the Explore post items. Empty or missing: every list shows its meta.
   */
  listsWithoutMeta?: readonly ListWithoutMeta[]
  /**
   * The brand's page addresses end in `/`, as on the WordPress site it replaces (takesTrailingSlash): the proxy
   * redirects to them and brandPath builds them. Missing: no trailing slash, the proxy removes one.
   */
  trailingSlash?: boolean
}

/** A home list that a brand can draw without meta lines (see `listsWithoutMeta`). */
export type ListWithoutMeta = 'awards' | 'research' | 'posts'

/** Whether a brand's home draws this list's items without a meta line. */
export function showsListMeta(brand: BrandKey, list: ListWithoutMeta): boolean {
  return !BRANDS[brand].listsWithoutMeta?.includes(list)
}

export const BRANDS: Record<BrandKey, BrandDefaults> = {
  wealthbriefing: {
    title: 'WealthBriefing',
    domain: 'wealthbriefing.com',
    host: 'www.wealthbriefing.com',
    region: 'uk',
    colors: {
      accent: '#174493',
      accentHover: '#10377D',
      accentSubtle: '#DCE6F6',
      focus: '#2860B5',
      surfaceHover: '#F6F9FE',
    },
    stagingHost: 'wealthbriefing.vercel.app',
    cookieYesId: 'e545f25d435d3b4467bbf46d',
    stagingCookieYesId: '9d28ec95613cbbd24c7107c2170f962d',
    gtmId: 'GTM-N289V7M',
    headerType: 'publicationHeader',
    footerType: 'publicationFooter',
  },
  wealthbriefingasia: {
    title: 'WealthBriefingAsia',
    domain: 'wealthbriefingasia.com',
    host: 'www.wealthbriefingasia.com',
    region: 'asia',
    colors: {
      accent: '#B41412',
      accentHover: '#8E100E',
      accentSubtle: '#F6DCDC',
      focus: '#C8302D',
      surfaceHover: '#FEF6F6',
    },
    stagingHost: 'wealthbriefingasia.vercel.app',
    cookieYesId: '03381813954b133e7cdf2450',
    stagingCookieYesId: 'abb17c709303d6c9838081cf8c498724',
    gtmId: 'GTM-TL59BQC',
    headerType: 'publicationHeader',
    footerType: 'publicationFooter',
  },
  familywealthreport: {
    title: 'Family Wealth Report',
    domain: 'familywealthreport.com',
    host: 'www.familywealthreport.com',
    region: 'us',
    colors: {
      accent: '#1B6B47',
      accentHover: '#14553A',
      accentSubtle: '#D6E8DD',
      focus: '#2A8A5A',
      surfaceHover: '#F3F8F5',
    },
    stagingHost: 'familywealthreport.vercel.app',
    cookieYesId: '78deb00b8c3da427e1870c0c',
    stagingCookieYesId: '0b2f1ff40d2362994fc4172b74205549',
    gtmId: 'GTM-MCCMFH8',
    headerType: 'publicationHeader',
    footerType: 'publicationFooter',
    // Forums and Summits (events) keep their "date | place" line.
    listsWithoutMeta: ['awards', 'research', 'posts'],
  },
  clearview: {
    title: 'ClearView Financial Media',
    domain: 'clearviewpublishing.com',
    host: 'clearviewpublishing.com',
    region: 'global',
    colors: {
      accent: '#B41412',
      accentHover: '#9A1110',
      accentSubtle: '#E5E7EB',
      focus: '#1F2B32',
      surfaceHover: '#F7F7F7',
    },
    stagingHost: 'clear-view-financial-media.vercel.app',
    cookieYesId: '5dc9e72922a775e9ef2c609f',
    stagingCookieYesId: 'ffc6076be0414fc6dd55aef34e9437ef',
    gtmId: 'GTM-N9LBW5C',
    headerType: 'clearviewHeader',
    footerType: 'clearviewFooter',
    trailingSlash: true,
  },
}

/** A brand's colours as the CSS custom properties the Tailwind colour tokens read (see globals.css). */
export function brandColorVars(colors: BrandColors): Record<string, string> {
  return {
    '--accent': colors.accent,
    '--accent-hover': colors.accentHover,
    '--accent-subtle': colors.accentSubtle,
    '--focus': colors.focus,
    '--surface-hover': colors.surfaceHover,
  }
}

/**
 * Origin a brand is served from in the current environment, from
 * `NEXT_PUBLIC_SITE_ENV`: the brand's primary host (`BRANDS[key].host`) on
 * `production`, `www` for the three publications and the apex for ClearView,
 * the other host redirecting to it (see docs/infrastructure.md); the Vercel
 * staging host on `staging`; and `{key}.localhost:3000` in development, over
 * https when `NEXT_PUBLIC_DEV_HTTPS=true`.
 */
export function brandOrigin(key: BrandKey): string {
  if (process.env.NEXT_PUBLIC_SITE_ENV === 'production') {
    return `https://${BRANDS[key].host}`
  }

  if (process.env.NEXT_PUBLIC_SITE_ENV === 'staging') {
    return `https://${BRANDS[key].stagingHost}`
  }

  const protocol = process.env.NEXT_PUBLIC_DEV_HTTPS === 'true' ? 'https' : 'http'

  return `${protocol}://${key}.localhost:3000`
}

/*
 * The trailing-slash rule of a brand whose addresses end in `/` (BRANDS[key].trailingSlash: ClearView Publishing, so
 * its URLs match the WordPress site they replace, `/about/`, `/events/{slug}/`). The proxy redirects a page address
 * without the slash to the one with it, and every URL the site builds for such a brand carries it (brandPath). The
 * other brands' addresses have none. Kept here, with no imports, because scripts load this file directly in Node.
 */

// Served as they are, never with a slash added: API routes, Studio's redirect, Next's own files and the old WordPress
// upload paths. Matched on the start of the path.
const BARE_PREFIXES = ['/api/', '/studio/', '/_next/', '/wp-content/']
const BARE_PATHS = ['/api', '/studio']

/**
 * Whether a page path takes a trailing slash: not the root, not one already ending in `/`, not a file (a last segment
 * with a dot: sitemap.xml, robots.txt, llms.txt, images) and not a path under BARE_PREFIXES.
 */
export function takesTrailingSlash(pathname: string): boolean {
  if (!pathname.startsWith('/') || pathname === '/' || pathname.endsWith('/')) {
    return false
  }

  const lower = pathname.toLowerCase()

  if (BARE_PATHS.includes(lower) || BARE_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return false
  }

  return !pathname.slice(pathname.lastIndexOf('/') + 1).includes('.')
}

/** A site path or href (`/path?query#hash`) with the trailing slash added when takesTrailingSlash says so. */
export function withTrailingSlash(href: string): string {
  const end = href.search(/[?#]/)
  const path = end === -1 ? href : href.slice(0, end)
  const rest = end === -1 ? '' : href.slice(end)

  return takesTrailingSlash(path) ? `${path}/${rest}` : href
}

/** A path without its trailing slashes, the root kept: the form the app's routes and lookups use. */
export const withoutTrailingSlash = (pathname: string): string => pathname.replace(/\/+$/, '') || '/'

/**
 * A site path or href as the brand addresses it: with the trailing slash on a `trailingSlash` brand (ClearView
 * Publishing, `/events/{slug}/?page=2`), as it is on the others. An absolute URL or an anchor is returned as it is.
 */
export function brandPath(key: BrandKey, href: string): string {
  return BRANDS[key].trailingSlash && href.startsWith('/') ? withTrailingSlash(href) : href
}

/** The absolute URL of a site path on the brand's origin (brandOrigin), in the brand's form (brandPath). */
export function brandUrl(key: BrandKey, path: string): string {
  return `${brandOrigin(key)}${brandPath(key, path.startsWith('/') ? path : `/${path}`)}`
}

// Keyed without `www`: resolveBrandFromHost strips it, so the apex and `www` hosts both resolve, whichever is primary.
const HOST_TO_BRAND: Record<string, BrandKey> = {}

for (const key of BRAND_KEYS) {
  HOST_TO_BRAND[BRANDS[key].domain] = key
  HOST_TO_BRAND[`${key}.localhost`] = key
  HOST_TO_BRAND[BRANDS[key].stagingHost] = key
}

/** The host name of a Host header: lowercased, without the port or the trailing dot of a fully qualified name. */
function hostName(host: string): string {
  return host.split(':')[0].toLowerCase().replace(/\.$/, '')
}

export function resolveBrandFromHost(host: string): BrandKey | null {
  const name = hostName(host)
  const withoutWww = name.startsWith('www.') ? name.slice(4) : name

  return HOST_TO_BRAND[withoutWww] ?? null
}

/**
 * Whether a host is one of a brand's live domain hosts: its primary host (`BRANDS[key].host`) or the other of apex and
 * `www`, which the Vercel domain config redirects to it. Staging, preview and local hosts are not.
 */
export function isPrimaryHost(host: string): boolean {
  const name = hostName(host)
  const domain = name.startsWith('www.') ? name.slice(4) : name

  return BRAND_KEYS.some((key) => BRANDS[key].domain === domain)
}

/** isPrimaryHost as a regular expression source for a `host` condition in next.config.ts (matched whole, without port). */
export const PRIMARY_HOST_PATTERN = `(www\\.)?(${BRAND_KEYS.map((key) => BRANDS[key].domain.replaceAll('.', '\\.')).join('|')})`

/**
 * Whether search engines may index what a host serves: a production build on a brand's live domain. Every other host
 * (the vercel.app staging hosts, previews, localhost) sends `X-Robots-Tag: noindex` (next.config.ts) and a
 * `Disallow: /` robots.txt.
 */
export function isIndexableHost(host: string): boolean {
  return process.env.NEXT_PUBLIC_SITE_ENV === 'production' && isPrimaryHost(host)
}

/**
 * Whether a host that maps to no brand may take its brand from the `brand` cookie or `DEFAULT_BRAND`. Outside
 * development only Vercel preview hosts and plain localhost do, so no variant of a live domain can be switched by a
 * visitor; in development any host does (a LAN address for testing on a phone).
 */
export function isPreviewHost(host: string): boolean {
  const env = process.env.NEXT_PUBLIC_SITE_ENV

  if (env !== 'production' && env !== 'staging') {
    return true
  }

  const name = hostName(host)

  return name.endsWith('.vercel.app') || name === 'localhost'
}

/**
 * Brand for a host that maps to no brand (Vercel preview URLs): the httpOnly `brand` cookie set by
 * /api/brand/{key}, else `DEFAULT_BRAND`, else null; always null on a host that is not a preview host. Call it only
 * after resolveBrandFromHost returned null, so a production host can never be switched by a visitor. Shared by the
 * proxy and the /api routes it skips.
 */
export function fallbackBrand(host: string, cookie: string | null | undefined): BrandKey | null {
  if (!isPreviewHost(host)) {
    return null
  }

  if (cookie && isBrandKey(cookie)) {
    return cookie
  }

  const fromEnv = process.env.DEFAULT_BRAND
  if (fromEnv && isBrandKey(fromEnv)) {
    return fromEnv
  }

  return null
}
