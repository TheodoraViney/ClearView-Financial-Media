import { createHash } from 'node:crypto'

/**
 * Legacy article URLs and the map that redirects them to the archive.
 *
 * The map lives in `data/legacy-redirects/{shard}.json`, each shard an object
 * of `{ [legacy key]: target }`. The key holds no domain: on all three
 * editorial domains a legacy path leads to the same article. The target is
 * `{brand key}:/archive/{id}/{slug}` for an article, so the redirect lands on
 * the article's canonical brand in one hop, or a bare path for a target on the
 * domain the request came in on. `scripts/build-legacy-redirects.mjs` writes
 * the shards with the functions below, so lookups and the build always agree
 * on the key and the target. Keep this file free of `@/` imports: the scripts
 * load it directly with Node.
 */

export const LEGACY_REDIRECTS_DIR = 'data/legacy-redirects'

/** Request header in which the proxy hands the original legacy path and query to the redirect handler. */
export const LEGACY_URL_HEADER = 'x-legacy-url'

/** Added to legacy paths ending in `.php` by a Cloudflare URL rewrite, as Vercel's firewall denies such paths. */
export const LEGACY_PHP_SUFFIX = '/_'

/** The legacy path without the Cloudflare marker: `/html/section.php/_` reads as `/html/section.php`. */
export function withoutLegacyPhpSuffix(pathname: string): string {
  return pathname.endsWith(`.php${LEGACY_PHP_SUFFIX}`) ? pathname.slice(0, -LEGACY_PHP_SUFFIX.length) : pathname
}

/** wealthbriefing.com used `/html/article.php/...`, the other two `/article.php/...`. */
const LEGACY_ARTICLE_PATH = /^\/(?:html\/)?article\.php(?:\/|$)/

const LEGACY_ID = /^[1-9]\d{0,8}$/

export function isLegacyArticlePath(pathname: string): boolean {
  return LEGACY_ARTICLE_PATH.test(pathname)
}

/**
 * Map key for a legacy URL: the percent-decoded, NFC path, plus `?id=N` when
 * present. Other query parameters, such as campaign tags, are ignored.
 * Clients encode the same path differently, so the key compares decoded text.
 */
export function legacyKey(pathname: string, searchParams: URLSearchParams): string {
  let path: string

  try {
    path = decodeURIComponent(pathname).normalize('NFC')
  } catch {
    path = pathname
  }

  const id = searchParams.get('id')

  return id && LEGACY_ID.test(id) ? `${path}?id=${id}` : path
}

/** Shard file name for a key: the first byte of its SHA-256, so 256 shards. */
export function legacyShard(key: string): string {
  return `${createHash('sha256').update(key).digest('hex').slice(0, 2)}.json`
}

/** A shard value: `{brand key}:{path}` for a target on that brand's origin, or a bare path for the request's own host. */
export function legacyTargetValue(brand: string | null, path: string): string {
  return brand ? `${brand}:${path}` : path
}

const BRAND_TARGET = /^([a-z]+):(\/.*)$/

/** A shard value split into its brand key (null: the request's own host) and path. The brand key is not checked here. */
export function parseLegacyTarget(value: string): { brand: string | null; path: string } {
  const match = BRAND_TARGET.exec(value)

  return match ? { brand: match[1], path: match[2] } : { brand: null, path: value }
}
