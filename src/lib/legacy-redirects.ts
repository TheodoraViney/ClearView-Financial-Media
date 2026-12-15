import { createHash } from 'node:crypto'

/**
 * Legacy article URLs and the map that redirects them to the archive.
 *
 * The map lives in `data/legacy-redirects/{shard}.json`, each shard an object
 * of `{ [legacy key]: target }`. The key holds no domain: on all three
 * editorial domains a legacy path leads to the same article. The target is
 * `{brand key}:/archive/{id}/{slug}` for an article (`{brand key}:/posts/{slug}`
 * or `clearview:/resource/{slug}` for one brought into the CMS), so the redirect
 * lands on the article's canonical brand in one hop, or a bare path for a target on the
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

/**
 * `id=N` as a parameter of a raw query string, wherever it sits. Some links carry the `?` before it encoded
 * (`…-Franklin-Templeton%3Fid=209635`), which the legacy site still read as the id.
 */
const LEGACY_ID_PARAM = /(?:^|[?&]|%3F)id=([1-9]\d{0,8})(?=&|$)/i

/** `…?id=N`, `…&id=N` or `…%3Fid=N` closing a raw path and query. */
const TRAILING_LEGACY_ID = /^(.*)(?:[?&]|%3F)id=([1-9]\d{0,8})$/i

/**
 * The article id of a legacy URL, read from the raw query string (`?…` as requested). A `?` in a title sent
 * unencoded ends the path early, so the query reads `-–-Bank-Of-Singapore?id=205494` and URLSearchParams finds no
 * `id`; the pattern still does.
 */
export function legacyArticleId(search: string): number | null {
  const match = LEGACY_ID_PARAM.exec(search)

  return match ? Number(match[1]) : null
}

/**
 * Map keys to try for a legacy article URL, in order. First, when a `?` in the title came unencoded, the path and
 * query read back as one path with any closing `?id=N` kept as the id: the map's key for such a title holds the `?`
 * as text, as the sitemap encoded it. Then the key as the map is built (`legacyKey`) and the same without a trailing
 * slash, except when the query holds an id that URLSearchParams missed: that path is cut short at the `?` and may
 * name another article, so the id decides instead.
 */
export function legacyKeyCandidates(pathname: string, search: string): string[] {
  const params = new URLSearchParams(search)
  const keys: string[] = []

  if (search.length > 1) {
    const whole = pathname + search
    const withId = TRAILING_LEGACY_ID.exec(whole)

    keys.push(withId ? legacyKey(withId[1], new URLSearchParams({ id: withId[2] })) : legacyKey(whole, new URLSearchParams()))
  }

  const key = legacyKey(pathname, params)
  const cutShort = legacyArticleId(search) !== null && !key.includes('?id=')

  if (!cutShort) {
    keys.push(key)

    const bare = pathname.replace(/\/+$/, '')

    if (bare !== pathname && bare !== '') {
      keys.push(legacyKey(bare, params))
    }
  }

  return [...new Set(keys)]
}

/** Marks a loose key in the map, so it never meets a key as spelled. */
const LOOSE_KEY_MARK = '~'

/** Shorter loose titles are too generic to name one article. */
const LOOSE_KEY_MIN_LENGTH = 6

/**
 * Loose map key for a legacy article title: the title alone, as the legacy site matched it, with nothing that
 * links and crawlers spell differently. Percent-decoding repeats for a twice-encoded link (`%252C`); anything up to
 * the last `article.php/` goes, so `/html/` and relative-link chains (`/article.php/article.php/…`) read as the
 * title; then lower case, `_dash_` (the legacy site's own spelling of `-`) as `-`, apostrophes dropped
 * (`who's`, `who’s` and `whos` meet), and every other run of punctuation or space as one `-`. Null for a path that
 * holds no title, such as a script or a page file.
 */
export function legacyLooseKey(path: string): string | null {
  let text = path

  for (let i = 0; i < 3; i++) {
    let decoded: string

    try {
      decoded = decodeURIComponent(text)
    } catch {
      break
    }

    if (decoded === text) {
      break
    }

    text = decoded
  }

  const marker = text.lastIndexOf('article.php/')
  const title = marker === -1 ? '' : text.slice(marker + 'article.php/'.length)

  if (/\.(?:php|s?html?|aspx?)$/i.test(title)) {
    return null
  }

  const loose = title
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll('_dash_', '-')
    .replaceAll('&amp;', '&')
    .replace(/['’‘`´]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')

  return loose.length >= LOOSE_KEY_MIN_LENGTH ? `${LOOSE_KEY_MARK}${loose}` : null
}

/**
 * Loose keys to try for a legacy URL the map missed as spelled. A `?` sent unencoded in a title cuts the path
 * short, so the query (without a closing id) is read back into the title too, unless it holds parameters. When
 * such a URL also names its article by an id the archive lacks, the short title alone is not tried: it is often
 * a reused column title (`What's New In Investments, Funds?`) and would lead to another article.
 */
export function legacyLooseKeyCandidates(pathname: string, search: string): string[] {
  // A closing `=` is how some clients send a bare query (`?-Trump-Might-Put-That-On-The-Menu=`).
  const rest = search.replace(TRAILING_LEGACY_ID, '$1').replace(/=$/, '')
  const queryId = new URLSearchParams(search).get('id')?.trim() ?? ''
  const cutShort = legacyArticleId(search) !== null && !LEGACY_ID.test(queryId)
  const keys = [
    rest.length > 1 && !rest.includes('=') ? legacyLooseKey(pathname + rest) : null,
    cutShort ? null : legacyLooseKey(pathname),
  ]

  return [...new Set(keys.filter((key) => key !== null))]
}

/**
 * Loose keys for the map's article keys (legacy article paths): each leads to the article its titles name; titles
 * that meet in one loose key but lead to different articles (a reused title, such as a daily column) lead to the
 * most recent article, the rule for a reused legacy address.
 */
export function looseLegacyKeys(map: ReadonlyMap<string, string>): Map<string, string> {
  const groups = new Map<string, Set<string>>()

  for (const [key, value] of map) {
    const path = key.replace(/\?id=\d+$/, '')
    const loose = isLegacyArticlePath(path) ? legacyLooseKey(path) : null

    if (loose) {
      groups.set(loose, (groups.get(loose) ?? new Set()).add(value))
    }
  }

  return new Map([...groups].map(([loose, values]) => [loose, latestLegacyTarget([...values])]))
}

/** The value leading to the most recent article (ids are sequential); ties (non-archive targets) take the lesser value. */
function latestLegacyTarget(values: readonly string[]): string {
  return values.reduce((best, value) => {
    const rank = targetArchiveId(value) ?? -1
    const bestRank = targetArchiveId(best) ?? -1

    return rank > bestRank || (rank === bestRank && value < best) ? value : best
  })
}

/** The archive id a map value leads to, or null for any other target. */
function targetArchiveId(value: string): number | null {
  const match = /\/archive\/(\d+)(?:\/|$)/.exec(parseLegacyTarget(value).path)

  return match ? Number(match[1]) : null
}

/**
 * The map with its keys in lower case, so a legacy URL whose title differs from the sitemap's only in case
 * (`ousted-tiedemann-…` for `Ousted-Tiedemann-…`) finds its article: the handler looks a key up as it is, then in
 * lower case. Keys that meet in one lower-case key but lead to different articles (a title reused with another
 * case, each spelling its own article) also stay as they are, and their lower-case key leads to the spelling that is
 * already lower case, else to the most recent article (ids are sequential), the rule for a reused legacy address.
 */
export function foldLegacyKeyCase(map: ReadonlyMap<string, string>): { map: Map<string, string>; exceptions: number } {
  const groups = new Map<string, [string, string][]>()

  for (const entry of map) {
    const lowered = entry[0].toLowerCase()
    const group = groups.get(lowered)

    if (group) {
      group.push(entry)
    } else {
      groups.set(lowered, [entry])
    }
  }

  const folded = new Map<string, string>()
  let exceptions = 0

  for (const [lowered, group] of groups) {
    if (new Set(group.map(([, value]) => value)).size === 1) {
      folded.set(lowered, group[0][1])
      continue
    }

    exceptions++

    for (const [key, value] of group) {
      folded.set(key, value)
    }

    if (!folded.has(lowered)) {
      folded.set(lowered, latestLegacyTarget(group.map(([, value]) => value)))
    }
  }

  return { map: folded, exceptions }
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
