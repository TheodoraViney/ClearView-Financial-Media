import moved from '../../data/archive-moved-to-cms.json' with { type: 'json' }

import { brandPath, type BrandKey } from '../brands'

/**
 * Legacy articles brought into the CMS before launch: as posts (`post-legacy-{id}`) on an editorial brand, or as
 * ClearView resources (a `resource` with `legacyArticleId`). The archive leaves them out: no archive page, sitemap
 * entry or archive search record, and their legacy URLs lead to the post or resource. Written by
 * `scripts/archive/moved-to-cms.ts`.
 */
export type ArchiveMovedToCms = Record<string, { brand: BrandKey; type: 'post' | 'resource'; slug: string }>

export const ARCHIVE_MOVED_TO_CMS_FILE = 'data/archive-moved-to-cms.json'

const MOVED = moved as ArchiveMovedToCms

/**
 * The post or resource a moved legacy article became, on its brand (a post's canonical brand, ClearView for a
 * resource); undefined for an article that stays in the archive.
 */
export function movedToCms(id: number | string): { brand: BrandKey; path: string } | undefined {
  const entry = MOVED[String(id)]

  if (!entry) {
    return undefined
  }

  const base = entry.type === 'resource' ? '/resource/' : '/posts/'

  // In the brand's form (brandPath): a resource's ClearView path ends in `/`.
  return { brand: entry.brand, path: brandPath(entry.brand, `${base}${encodeURIComponent(entry.slug)}`) }
}
