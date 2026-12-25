import { cache } from 'react'

import { brandOrigin, canonicalBrand, type BrandKey } from '@/brands'

import { archiveIndexEntry } from './archive-index'
import { movedToCms } from './archive-moved'
import { archiveArticlePath } from './archive-path'
import { archiveSlugHash } from './archive-sitemap'

/**
 * Legacy archive articles, read from the archive Worker in front of R2.
 *
 * `ARCHIVE_ORIGIN` is the Worker's origin with no trailing slash. The Worker
 * serves `/records/{id}` as JSON (404 when unknown) and `/media/{path}`, which
 * next.config exposes as `/archive-media/{path}`. `ARCHIVE_RECORDS_TOKEN` is
 * sent with record requests when set, see the Worker's README.
 */

/**
 * How long one record request may take, and how many are made. A connection reset (a pooled keep-alive socket the
 * Worker side already closed, often after the instance was suspended) or a timeout gets one fresh attempt: up to 6 s.
 */
const ARCHIVE_TIMEOUT_MS = 3000
const ARCHIVE_ATTEMPTS = 2

/** A failure with no answer from the Worker: undici's `fetch failed` (ECONNRESET and the like) or our timeout. */
const isNetworkFailure = (error: unknown): boolean =>
  error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError')

async function fetchRecord(url: string, headers: HeadersInit | undefined): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetch(url, { headers, signal: AbortSignal.timeout(ARCHIVE_TIMEOUT_MS) })
    } catch (error) {
      if (attempt >= ARCHIVE_ATTEMPTS || !isNetworkFailure(error)) {
        throw error
      }
    }
  }
}

/** Legacy ids are positive integers; the Worker applies the same cap. */
const ARCHIVE_ID = /^[1-9]\d{0,8}$/

/** The id from a URL segment, or null for anything that is not a plain legacy id. */
export function parseArchiveId(value: string | null | undefined): number | null {
  return value && ARCHIVE_ID.test(value) ? Number(value) : null
}

/** The oldest static archive form, `/archive/{title_with_underscores}_{id}.html`: the trailing number is today's id. */
const LEGACY_HTML_ARCHIVE_FILE = /^[^/]+_([1-9]\d{0,8})\.html$/

/**
 * The id from a legacy static archive file name such as `singapore_investment_director_returns_to_6041.html`, or null
 * for any other segment. The title part is cosmetic, as the slug is today.
 */
export function parseLegacyHtmlArchiveId(segment: string | null | undefined): number | null {
  const match = segment ? LEGACY_HTML_ARCHIVE_FILE.exec(segment) : null

  return match ? Number(match[1]) : null
}

export type ArchiveAttachment = {
  filename: string | null
  filetype: string | null
  filesize: number | null
  path: string | null
}

/** Event fields of an event-type article. The HTML fields went through the export allowlist. */
export type ArchiveEvent = {
  venue: string | null
  time: string | null
  endDate: string | null
  agenda: string | null
  speakers: string | null
  sponsors: string | null
  [key: string]: unknown
}

/**
 * One archived article as the export writes it. Only the fields the site uses
 * are typed. The author fields are per-article columns in the legacy table, not
 * a shared author record.
 */
export type ArchiveRecord = {
  id: number
  slug: string
  title: string
  standfirst: string | null
  bodyHtml: string
  /** Editorial date, "2020-01-31", or null. */
  date: string | null
  /** Brand keys that publish the article. The first is its canonical home. */
  publications: string[]
  /** Type label per brand, such as "Breaking News". */
  types: Record<string, string>
  author: { name: string | null; jobTitle: string | null; location: string | null; [key: string]: unknown } | null
  /** Legacy taxonomy. Shown only in search results until the client approves a mapping to CMS categories. */
  taxonomy?: {
    categories?: string[] | null
    region?: string | null
    country?: string | null
    [key: string]: unknown
  } | null
  media: {
    /** `/archive-media/...` or an external https URL. */
    image: string | null
    /** Vimeo video id. */
    videoId: string | null
    attachment: ArchiveAttachment | null
    [key: string]: unknown
  }
  event: ArchiveEvent | null
  [key: string]: unknown
}

function archiveOrigin(): string {
  const origin = process.env.ARCHIVE_ORIGIN

  if (!origin) {
    throw new Error('ARCHIVE_ORIGIN is not set')
  }

  return origin.replace(/\/+$/, '')
}

/**
 * The record for a legacy id, or null when the archive has none. Any other
 * failure throws.
 *
 * Fetched once per request: `cache()` shares it between the metadata and the
 * page. It is deliberately not `'use cache'`. The default in-memory handler
 * keeps each entry's render context alive, about 0.9 MB per article against
 * the few KB it counts, so a crawl through 100k articles exhausts the
 * instance's memory long before the LRU evicts anything.
 */
export const getArchiveRecord = cache(async (id: number): Promise<ArchiveRecord | null> => {
  if (!ARCHIVE_ID.test(String(id))) {
    return null
  }

  // The Worker checks the token only once its own secret is set, so either side can be deployed first.
  const token = process.env.ARCHIVE_RECORDS_TOKEN
  // A Worker that does not answer twice throws here, like any other failure, rather than holding the request open.
  const response = await fetchRecord(`${archiveOrigin()}/records/${id}`, token ? { 'X-Archive-Token': token } : undefined)

  if (response.status === 404) {
    return null
  }

  if (!response.ok) {
    throw new Error(`Archive record ${id}: HTTP ${response.status}`)
  }

  return (await response.json()) as ArchiveRecord
})

/**
 * Whether the Worker returns the record for `id` right now. The proxy asks this before it lets Cloudflare keep an
 * article page (src/proxy.ts, ARCHIVE_EDGE_CACHE): the page's 200 goes out with the layout, before the page reads the
 * record, so a Worker failure would otherwise stay cached as an error page. Costs one Worker call, on a cache miss only.
 */
export async function archiveRecordAvailable(id: number): Promise<boolean> {
  try {
    return (await getArchiveRecord(id)) !== null
  } catch (error) {
    console.warn(`archive: record ${id} unavailable in the proxy, page not cached at the edge`, error)

    return false
  }
}

/**
 * What the proxy does with an `/archive/{id}/...` path before any rendering, so the status is real: the article page
 * streams after the layout, where a 404 or a redirect would go out as a 200. `missing` for no article (a host without
 * the archive, an id that is not a legacy id, or one the archive does not hold), `redirect` to the canonical path for
 * any other slug or none, `render` for the canonical path, and null for a path that is not an article's or a Worker
 * failure (the page then renders, or fails, as it would). The sitemap routes under /archive/sitemap/ are not articles.
 * The legacy static form `/archive/{title}_{id}.html` is read as `/archive/{id}`, so it always redirects.
 *
 * Decided from the archive index (src/lib/archive-index.ts) without asking the Worker, so a view costs the Worker one
 * request, the page's: the canonical path renders and an id the archive does not hold is missing. The Worker is asked
 * only for the canonical slug of a redirect, and for an article moved to the CMS, which the index leaves out.
 * `indexedId` is the id of a canonical path the index confirmed, null for a path the Worker had to decide: only the
 * former may be kept at the edge.
 */
export async function archiveRequest(
  pathname: string,
  hasArchive: boolean,
): Promise<{ action: 'missing' } | { action: 'render'; indexedId: number | null } | { action: 'redirect'; path: string } | null> {
  const match = /^\/archive\/([^/]+)(?:\/(.*))?$/.exec(pathname)

  if (!match || (match[1] === 'sitemap' && match[2] !== undefined)) {
    return null
  }

  // A legacy static file (`/archive/{title}_{id}.html`, one segment) takes the path of `/archive/{id}`: one redirect
  // to the canonical address, or missing.
  const id = (match[2] === undefined ? parseLegacyHtmlArchiveId(match[1]) : null) ?? parseArchiveId(match[1])

  if (!hasArchive || id === null) {
    return { action: 'missing' }
  }

  const indexed = archiveIndexEntry(id)

  if (!indexed && !movedToCms(id)) {
    return { action: 'missing' }
  }

  // The canonical path: the decoded slug is the article's, as in the comparison below.
  const slug = match[2] === undefined ? null : safeDecode(match[2])

  if (indexed && slug !== null && archiveSlugHash(slug) === indexed.slugHash) {
    return { action: 'render', indexedId: id }
  }

  let record: ArchiveRecord | null

  try {
    record = await getArchiveRecord(id)
  } catch (error) {
    console.warn(`archive: record ${id} unavailable in the proxy, the page decides`, error)

    return null
  }

  if (!record) {
    return { action: 'missing' }
  }

  const path = archiveArticlePath(record)

  return pathname === path || safeDecode(pathname) === safeDecode(path)
    ? { action: 'render', indexedId: null }
    : { action: 'redirect', path }
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

// Defined in archive-path.ts, which the legacy redirect resolver loads without the rest of this file.
export { archiveArticlePath }

/**
 * Absolute canonical URL of an archived article. Every editorial domain renders it; the article's first publication
 * is canonical, else the brand being rendered.
 */
export function archiveCanonicalUrl(record: Pick<ArchiveRecord, 'id' | 'slug' | 'publications'>, brand: BrandKey): string {
  return `${brandOrigin(canonicalBrand(record.publications, brand))}${archiveArticlePath(record)}`
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' }

/** Archive body HTML as plain text, for the meta description and the reading time. The body comes from the export allowlist. */
export function archivePlainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_match, name: string) => ENTITIES[name])
    .replace(/\s+/g, ' ')
}
