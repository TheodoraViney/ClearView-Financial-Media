import { brandOrigin, brandPath, isEditorialBrandKey, type BrandKey } from '../brands'

import { archiveArticlePath } from './archive-path'
import {
  legacyArticleId,
  legacyGarbledArticleId,
  legacyKeyCandidates,
  legacyLooseKeyCandidates,
  legacyShard,
  parseLegacyTarget,
  withoutLegacyPhpSuffix,
} from './legacy-redirects'
import { isLegacyPagePath, legacyPrintArticleId, resolveLegacyPage } from './legacy-routes'

/**
 * Where a legacy URL redirects: the one decision behind the site's handler
 * (`src/app/sites/[brand]/legacy-article/route.ts`) and the Cloudflare Worker that answers the same addresses at the
 * edge (`infra/legacy-redirects-worker`). Both call resolveLegacyRedirect with their own readers of the same data,
 * so there is one copy of the rules. `pnpm redirects:parity` proves the two agree on every legacy URL.
 *
 * Runtime-neutral: relative imports only, nothing read from disk or from the request here.
 *
 * The target comes from the generated map in `data/legacy-redirects/`, read one shard at a time. The map holds the
 * URLs of the legacy sitemaps. Search engines also know other spellings of the same articles: `?id=N` alone,
 * `?id=N&page=2`, a retitled path with the same id, a title in another case. A URL the map misses is tried with an
 * unencoded `?` read back into the title, each key as spelled and then in lower case (the map stores keys in lower
 * case), then by its id in the archive (as a print view), then by its loose title key (punctuation, encoding and
 * `/html/` aside, `legacyLooseKey`). What is still missing is a miss, not a redirect to the home page, which search
 * engines would treat as a soft 404.
 */

/** The readers of the map and of the archive. A reader may throw or reject: see resolveLegacyRedirect. */
export interface LegacyRedirectData {
  /** One shard of the map by its file name (legacyShard): `{ [legacy key]: target }`. */
  shard(name: string): Promise<Record<string, string>>
  /** An archived article's canonical brand, or undefined when the archive has no such article. */
  archiveIndexEntry(id: number): { brand: BrandKey } | undefined | Promise<{ brand: BrandKey } | undefined>
  /** The slug of an archived article whose canonical brand is `brand`, or undefined when that brand does not list it. */
  archiveSitemapSlug(brand: BrandKey, id: number): Promise<string | undefined>
  /** The post or resource an article brought into the CMS became, or undefined for one that stays in the archive. */
  movedToCms(id: number): { brand: BrandKey; path: string } | undefined
}

export type LegacyRedirectResult =
  /** `location` is absolute for a target on a brand's origin, relative for one on the request's own host. */
  | { kind: 'redirect'; status: 301 | 302; location: string; cacheControl: string }
  /** No target. `url` is the legacy path and query, without the Cloudflare marker, for the miss log. */
  | { kind: 'miss'; url: string }
  /** A shard or the archive sitemap could not be read: a temporary failure, not a miss. */
  | { kind: 'unavailable' }

/** A failed read of a map shard or of the archive sitemap. */
class UnavailableError extends Error {}

/** Runs a read of a shard or of the archive sitemap; a failure is logged and becomes an UnavailableError. */
async function read<T>(what: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    console.error(`legacy redirect: ${what} unavailable`, error)
    throw new UnavailableError(what)
  }
}

/** The map value for the first of the keys the map holds. */
async function lookupLegacyTarget(data: LegacyRedirectData, keys: readonly string[]): Promise<string | undefined> {
  for (const key of keys) {
    const shard = legacyShard(key)
    const value = (await read(`shard ${shard}`, () => data.shard(shard)))[key]

    if (value !== undefined) {
      return value
    }
  }

  return undefined
}

// ClearView only for a moved article's resource.
type Target = { brand: BrandKey | null; path: string }

/** Archive article `id` on its canonical brand (or the post or resource it became), or undefined when the archive has no such article. Throws when the sitemap data cannot be read. */
async function archiveTarget(data: LegacyRedirectData, id: number): Promise<Target | undefined> {
  // An article brought into the CMS: the post or ClearView resource it became.
  const moved = data.movedToCms(id)

  if (moved) {
    return moved
  }

  // The archive index and sitemap data, not the archive Worker: they list every archived article on its canonical
  // brand (its first publication), as canonicalBrand() names it.
  const indexed = await data.archiveIndexEntry(id)
  const slug = indexed && (await read(`archive sitemap ${indexed.brand}`, () => data.archiveSitemapSlug(indexed.brand, id)))

  return indexed && slug !== undefined ? { brand: indexed.brand, path: archiveArticlePath({ id, slug }) } : undefined
}

/** A path on the current host: one leading `/`, not `//` or `/\`, which browsers read as another host. */
const LOCAL_PATH = /^\/(?![/\\])/

/**
 * A map value as a target, if its brand is known and its path stays on a host of ours. A value without a brand stays
 * on the request's host.
 */
function mapTarget(value: string | undefined): Target | undefined {
  const parsed = value === undefined ? undefined : parseLegacyTarget(value)

  if (!parsed || !LOCAL_PATH.test(parsed.path)) {
    return undefined
  }

  if (parsed.brand === null) {
    return { brand: null, path: parsed.path }
  }

  if (isEditorialBrandKey(parsed.brand)) {
    return { brand: parsed.brand, path: parsed.path }
  }

  // ClearView Publishing carries no archive: only the resource a moved article became.
  return parsed.brand === 'clearview' && parsed.path.startsWith('/resource/')
    ? { brand: 'clearview', path: parsed.path }
    : undefined
}

/**
 * The answer for a legacy URL on `brand`. `legacyUrl` is the path and query as requested (the proxy's `x-legacy-url`),
 * with or without the Cloudflare marker. `statusFlag` is `LEGACY_REDIRECT_STATUS`: `'301'` once destinations are
 * confirmed under live traffic, anything else 302.
 *
 * A failed read of a shard or of the archive sitemap is logged and answered as `unavailable`. Any other error, a
 * throwing `archiveIndexEntry` or `movedToCms` included, is a bug and is thrown to the caller.
 */
export async function resolveLegacyRedirect(
  brand: BrandKey,
  legacyUrl: string,
  data: LegacyRedirectData,
  statusFlag: string | undefined,
): Promise<LegacyRedirectResult> {
  const legacy = new URL(legacyUrl, 'http://legacy.invalid')
  // `/html/article.php/_` (the Cloudflare marker on a bare `.php` path) reads as `/html/article.php`.
  const unmarked = withoutLegacyPhpSuffix(legacy.pathname)

  if (unmarked !== legacy.pathname) {
    legacy.pathname = unmarked
  }
  // A brand: the path on that brand's origin. Null: the path (or absolute URL) on the request's own host.
  let target: Target | undefined

  try {
    if (isLegacyPagePath(legacy.pathname, brand)) {
      const printId = legacyPrintArticleId(legacy.pathname, legacy.searchParams)

      if (printId !== null && isEditorialBrandKey(brand)) {
        target = await archiveTarget(data, printId)
      } else {
        const page = resolveLegacyPage(legacy.pathname, legacy.searchParams, brand)
        target = page ? { brand: null, path: page.path } : undefined
      }
    } else if (isEditorialBrandKey(brand)) {
      // As spelled first: only spellings that differ just in case from another article's are stored that way.
      const keys = legacyKeyCandidates(legacy.pathname, legacy.search)
      target = mapTarget(await lookupLegacyTarget(data, [...keys, ...keys.map((key) => key.toLowerCase())]))

      const id = target
        ? null
        : (legacyArticleId(legacy.search) ?? legacyGarbledArticleId(legacy.pathname, legacy.search))

      if (id !== null) {
        target = await archiveTarget(data, id)
      }

      // Last, the title as the legacy site matched it: a link that spells it with other punctuation, encoding or prefix.
      if (!target) {
        target = mapTarget(await lookupLegacyTarget(data, legacyLooseKeyCandidates(legacy.pathname, legacy.search)))
      }
    }
  } catch (error) {
    // A shard or the archive could not be read (logged in `read`). Any other error is a bug: let it surface.
    if (error instanceof UnavailableError) {
      return { kind: 'unavailable' }
    }

    throw error
  }

  if (target === undefined) {
    return { kind: 'miss', url: `${legacy.pathname}${legacy.search}` }
  }

  const status = statusFlag === '301' ? 301 : 302
  // A target with a brand goes to that brand's origin for this environment, the origin its canonical names. Otherwise
  // a relative path, so the reader stays on the host they came in on (also on previews and local ports); an absolute
  // target (ClearView Publishing) keeps its own origin. The path takes the target brand's form (brandPath): ClearView's
  // ends in `/`, so the reader gets there in one hop.
  const location = target.brand
    ? new URL(brandPath(target.brand, target.path), brandOrigin(target.brand)).toString()
    : target.path

  return {
    kind: 'redirect',
    status,
    location,
    // Browsers keep no copy of a 302, so a corrected map reaches them on the next visit.
    cacheControl: status === 301 ? 'public, max-age=86400' : 'no-store',
  }
}
