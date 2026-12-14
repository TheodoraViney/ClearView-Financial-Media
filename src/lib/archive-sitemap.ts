/**
 * The archive sitemap: every archived article, listed once, on the domain its
 * canonical tag names (its first publication). The other editorial domains
 * render the article too but leave it out, so search engines see one URL.
 *
 * `scripts/build-archive-sitemap.mjs` writes the data from the export records:
 * `data/archive-sitemap/{brand}/index.json` and one `{n}.json` per sitemap
 * file. Keep this file free of `@/` imports: the script loads it directly
 * with Node.
 */

export const ARCHIVE_SITEMAP_DIR = 'data/archive-sitemap'

/** Articles per sitemap file. Google accepts 50,000; smaller files keep each response quick. */
export const ARCHIVE_SITEMAP_FILE_SIZE = 10_000

/** One article: id, slug, and editorial date ("2020-01-31") or null. */
export type ArchiveSitemapEntry = [id: number, slug: string, date: string | null]

/** One brand's sitemap files, in order, each with its newest article date. */
export type ArchiveSitemapIndex = { files: { lastmod: string | null }[] }

/**
 * The proxy's archive index, built from the sitemap data by `scripts/build-archive-index.mjs`: every article's id,
 * canonical brand and slug hash, so the proxy can answer render, redirect or 404 without asking the archive Worker.
 */
export const ARCHIVE_INDEX_FILE = 'data/archive-index.json'

/** Canonical brands in the index, by position: the `brands` byte is an index into this list. */
export const ARCHIVE_INDEX_BRANDS = ['wealthbriefing', 'wealthbriefingasia', 'familywealthreport'] as const

/** `ids` and `hashes` are little-endian uint32 arrays, `brands` one byte per article, all base64 and sorted by id. */
export type ArchiveIndexData = { count: number; ids: string; hashes: string; brands: string }

const UTF8 = new TextEncoder()

/** 32-bit FNV-1a of the slug's UTF-8 bytes. */
export function archiveSlugHash(slug: string): number {
  let hash = 0x811c9dc5

  for (const byte of UTF8.encode(slug)) {
    hash = Math.imul(hash ^ byte, 0x01000193) >>> 0
  }

  return hash
}
