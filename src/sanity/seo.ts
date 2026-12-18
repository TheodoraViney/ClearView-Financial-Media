import type { Metadata } from 'next'
import { stegaClean } from 'next-sanity'

import { brandUrl, type BrandKey } from '@/brands'
import { INSTANCE_MEMO_TTL_MS, instanceMemo } from '@/lib/instance-memo'

import { brandTitle, fetchShell } from './brand-title'
import { toImage, toShareImage, type SanityImage } from './image'
import type { DynamicFetchOptions } from './live'

/** The projected `seo` object. Every field may be empty, and a document from before the SEO tab has none. */
export type SeoFields =
  | {
      title?: string | null
      description?: string | null
      image?: SanityImage | null
      canonical?: string | null
      noIndex?: boolean | null
    }
  | null
  | undefined

/** Metadata reads published content without stega, so it shares the published pages' cache entries. */
export const SEO_FETCH: DynamicFetchOptions = { perspective: 'published', stega: false }

const DESCRIPTION_MAX = 160
const DESCRIPTION_MIN = 70

/** Stega-clean text with its whitespace collapsed; empty string when there is none. */
export const plainText = (value: string | null | undefined): string =>
  (stegaClean(value) ?? '').replace(/\s+/g, ' ').trim()

/**
 * A meta description from plain text, at most 160 characters: the whole text when it fits, else the longest run of
 * whole sentences that fits (when that is at least 70 characters), else the text cut at a word with an ellipsis.
 * Null when empty.
 */
export function clipDescription(value: string | null | undefined): string | null {
  const text = plainText(value)

  if (!text) {
    return null
  }

  if (text.length <= DESCRIPTION_MAX) {
    return text
  }

  const head = text.slice(0, DESCRIPTION_MAX + 1)
  let sentenceEnd = -1

  for (const match of head.matchAll(/[.!?](?=\s|$)/g)) {
    if (match.index + 1 <= DESCRIPTION_MAX) {
      sentenceEnd = match.index + 1
    }
  }

  if (sentenceEnd >= DESCRIPTION_MIN) {
    return text.slice(0, sentenceEnd)
  }

  const word = text.lastIndexOf(' ', DESCRIPTION_MAX - 1)

  return `${text.slice(0, word > DESCRIPTION_MAX / 2 ? word : DESCRIPTION_MAX - 1).replace(/[\s,.;:]+$/, '')}…`
}

/**
 * An image that can be shared: it has an asset and is not an SVG, which link previews do not show. A record's own
 * image (not one chosen as a share image) must also be at least SHARE_MIN_WIDTH wide after its crop, so a thumbnail
 * is not blown up to 1200 pixels.
 */
function shareable(image: SanityImage | null | undefined, minWidth = 0): SanityImage | null {
  const media = toImage(image)

  return media && !media.src.split('?', 1)[0]?.endsWith('.svg') && media.width >= minWidth ? (image ?? null) : null
}

const SHARE_MIN_WIDTH = 600

/** An https URL typed by an editor, else null. */
function httpsUrl(value: string | null | undefined): string | null {
  const url = plainText(value)

  return /^https:\/\/[^\s]+$/i.test(url) ? url : null
}

/** "@handle" from an X handle typed with or without the @, else null. */
function xHandle(value: string | null | undefined): string | null {
  const handle = plainText(value).replace(/^@/, '')

  return /^[A-Za-z0-9_]{1,15}$/.test(handle) ? `@${handle}` : null
}

/** The brand's search and share defaults from Brand settings, through the brand layout's shell cache entry. */
export async function fetchBrandSeo(brand: BrandKey) {
  const { data } = await fetchShell(brand, SEO_FETCH)
  const settings = data.brand

  return {
    /** The brand title, for og:site_name. */
    siteName: stegaClean(brandTitle(brand, settings?.title)),
    /** "Name in titles", else the brand title: the brand part of every <title>. */
    titleName: plainText(settings?.seoSiteName) || stegaClean(brandTitle(brand, settings?.title)),
    description: plainText(settings?.seoDescription) || null,
    image: shareable(settings?.seoImage),
    favicon: settings?.favicon ?? null,
    xHandle: xHandle(settings?.xHandle),
    /** The logo as uploaded (SVG as a rule), with its pixel size: Organization structured data. */
    logo: settings?.logo?.asset?.url
      ? {
          url: settings.logo.asset.url,
          width: settings.logo.asset.metadata?.dimensions?.width ?? null,
          height: settings.logo.asset.metadata?.dimensions?.height ?? null,
        }
      : null,
    /**
     * The brand's profiles on other sites (Organization sameAs): the SEO tab's list, else the footer's icons. A bare
     * network address (https://x.com/) is a placeholder, not a profile, and is left out.
     */
    profiles: [
      ...new Set(
        (settings?.socialProfiles?.length ? settings.socialProfiles : (data.footer?.social ?? []).map((item) => item.url))
          .map(httpsUrl)
          .filter((url): url is string => Boolean(url) && /^https:\/\/[^/]+\/[^?#\s]+/i.test(url ?? '')),
      ),
    ],
  }
}

/**
 * Another brand's defaults on a route rendered per request and never stored (an archive article on a host that is not
 * its canonical brand's). The host's own shell comes with the route's prerendered layout; another brand's is a cache
 * read on every request, so an instance keeps its own short copy (src/lib/instance-memo.ts). A publish of that brand's
 * settings, header or footer shows there up to an hour later. Never for the host's own brand or a prerendered page.
 */
export const fetchOtherBrandSeo = instanceMemo((brand: BrandKey) => fetchBrandSeo(brand), {
  ttlMs: INSTANCE_MEMO_TTL_MS,
  maxEntries: 10,
})

/** The canonical URL: the editor's override when it is an https URL, else `path` on the brand's origin, in its form (brandUrl). Null without either. */
export function canonicalUrl({ brand, path, seo }: { brand: BrandKey; path: string | null; seo?: SeoFields }): string | null {
  return httpsUrl(seo?.canonical) ?? (path ? brandUrl(brand, path) : null)
}

/**
 * The record's share image without the brand default: `seo.image`, else the first of the record's own images that
 * can be shared (no SVG, at least SHARE_MIN_WIDTH wide). Null when none qualifies.
 */
export function recordShareImage(
  seo: SeoFields,
  images: (SanityImage | null | undefined)[] | undefined,
): SanityImage | null {
  return shareable(seo?.image) ?? (images ?? []).map((image) => shareable(image, SHARE_MIN_WIDTH)).find(Boolean) ?? null
}

export type PageMetadataInput = {
  /** The brand of the host being rendered: its defaults, site name and X handle. */
  brand: BrandKey
  /** The page's own path, without query string, on the canonical brand's origin. Null: no canonical. */
  path: string | null
  /** The brand whose origin the canonical uses and whose title is og:site_name, when it differs from the host's (a post's first brand). */
  canonicalBrand?: BrandKey
  /**
   * The route renders per request and is never stored (the archive article): another canonical brand's defaults may
   * come from the server instance's copy (fetchOtherBrandSeo). A prerendered page leaves it out.
   */
  perRequest?: boolean
  /** The document's `seo` object. */
  seo?: SeoFields
  /** The record's own title, used when `seo.title` is empty. */
  title?: string | null
  /**
   * The whole page title, replacing `seo.title` and `title` (for example a category with its programme). The brand
   * layout's template still adds the brand.
   */
  pageTitle?: string | null
  /** The record's own text (standfirst, intro, summary), used when `seo.description` is empty; cut to 160 characters. */
  description?: string | null
  /** The record's own images in order of preference, used when `seo.image` is empty. SVGs are skipped. */
  images?: (SanityImage | null | undefined)[]
  /**
   * A record image known only by its absolute URL, with no stored size (an archived article's), used when `seo.image`
   * and `images` give none. Its size is unknown, so the X card is the small `summary`.
   */
  imageUrl?: string | null
  /** Noindex whatever `seo.noIndex` says, such as a filtered listing view. */
  noIndex?: boolean
  /** The brand's home page: the title reads "{brand} | {seo title}", or the brand title alone. */
  home?: boolean
  /** Open Graph article fields; their presence makes og:type `article`. */
  article?: {
    publishedTime?: string | null
    modifiedTime?: string | null
    section?: string | null
    authors?: (string | null | undefined)[]
  }
}

/**
 * A page's metadata from its `seo` object, its own content and the brand's defaults, in that order of preference:
 * title, description, canonical, robots, Open Graph and X card. The brand layout adds the brand to the title and sets
 * `metadataBase` and the icons. Pass stega-free values (published, `stega: false`); text is cleaned once more anyway.
 */
export async function pageMetadata(input: PageMetadataInput): Promise<Metadata> {
  const { brand, seo } = input
  // The canonical brand names the site in link previews, so a post shared from a second brand's host shows its own.
  const [defaults, canonicalDefaults] = await Promise.all([
    fetchBrandSeo(brand),
    input.canonicalBrand && input.canonicalBrand !== brand
      ? (input.perRequest ? fetchOtherBrandSeo : fetchBrandSeo)(input.canonicalBrand)
      : null,
  ])

  const ownTitle = plainText(input.pageTitle) || plainText(seo?.title) || plainText(input.title)
  // Home pages lead with the brand, as the legacy home pages did; any other page gets " | {brand}" from the template.
  const title: Metadata['title'] = input.home
    ? { absolute: ownTitle ? `${defaults.titleName} | ${ownTitle}` : defaults.siteName }
    : ownTitle || undefined
  const shareTitle = input.home ? (ownTitle ? `${defaults.titleName} | ${ownTitle}` : defaults.siteName) : ownTitle || defaults.siteName

  const description =
    plainText(seo?.description) || clipDescription(input.description) || defaults.description || undefined

  const canonical = canonicalUrl({ brand: input.canonicalBrand ?? brand, path: input.path, seo }) ?? undefined

  // Without an image of its own the page shares the canonical brand's default, which belongs with its site name.
  const ownImage = recordShareImage(seo, input.images)
  const urlImage = ownImage ? null : stegaClean(input.imageUrl) || null
  const shareImage = urlImage ? { url: urlImage, alt: '' } : toShareImage(ownImage ?? (canonicalDefaults ?? defaults).image)
  const image = shareImage ? { ...shareImage, alt: shareImage.alt || shareTitle } : null

  const article = input.article
  const authors = (article?.authors ?? []).map(plainText).filter(Boolean)

  return {
    title,
    description,
    ...(canonical ? { alternates: { canonical } } : {}),
    ...(input.noIndex || seo?.noIndex ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      ...(article
        ? {
            type: 'article' as const,
            ...(article.publishedTime ? { publishedTime: stegaClean(article.publishedTime) } : {}),
            ...(article.modifiedTime ? { modifiedTime: stegaClean(article.modifiedTime) } : {}),
            ...(plainText(article.section) ? { section: plainText(article.section) } : {}),
            ...(authors.length ? { authors } : {}),
          }
        : { type: 'website' as const }),
      title: shareTitle,
      description,
      url: canonical,
      siteName: (canonicalDefaults ?? defaults).siteName,
      locale: 'en_GB',
      images: image ? [image] : undefined,
    },
    twitter: {
      card: urlImage ? 'summary' : 'summary_large_image',
      ...(defaults.xHandle ? { site: defaults.xHandle } : {}),
      title: shareTitle,
      description,
      images: image ? [{ url: image.url, alt: image.alt }] : undefined,
    },
  }
}

const FAVICON_SIZES = [32, 192] as const
/** `/favicon.ico`: 48×48, the smallest size Google Search asks a favicon to be. */
const FAVICON_ICO_SIZE = 48

/** The favicon's Sanity CDN address without loader parameters, or null without a favicon. */
function faviconBase(favicon: SanityImage | null | undefined): string | null {
  const media = toImage(favicon ? { asset: favicon.asset } : null)

  return media ? (media.src.split('?', 1)[0] ?? media.src) : null
}

/** A square PNG rendition of the favicon, resized on the Sanity CDN. */
function faviconPng(base: string, size: number): string {
  return `${base}?w=${size}&h=${size}&fit=crop&fm=png`
}

/** The brand's favicon as a 48×48 PNG for `/favicon.ico`, or null without a favicon in Brand settings. */
export function brandFaviconIco(favicon: SanityImage | null | undefined): string | null {
  const base = faviconBase(favicon)

  return base ? faviconPng(base, FAVICON_ICO_SIZE) : null
}
const APPLE_ICON_SIZE = 180

/**
 * The brand's favicon from Brand settings as explicit links: an SVG as itself (any size) with PNG renditions for
 * browsers without SVG favicons, a PNG resized on the Sanity CDN; plus a 180×180 PNG apple-touch icon. Undefined
 * without a favicon. Browsers ask for /favicon.ico wherever a page names no icon (an XML file, for one), answered by
 * src/app/sites/[brand]/favicon.ico/route.ts with the same favicon.
 */
export function brandIcons(favicon: SanityImage | null | undefined): Metadata['icons'] {
  const base = faviconBase(favicon)

  if (!base) {
    return undefined
  }

  const svg = base.endsWith('.svg')
  const png = (size: number) => faviconPng(base, size)

  return {
    icon: [
      ...(svg ? [{ url: base, type: 'image/svg+xml', sizes: 'any' }] : []),
      ...FAVICON_SIZES.map((size) => ({ url: png(size), type: 'image/png', sizes: `${size}x${size}` })),
    ],
    apple: [{ url: png(APPLE_ICON_SIZE), type: 'image/png', sizes: `${APPLE_ICON_SIZE}x${APPLE_ICON_SIZE}` }],
  }
}
