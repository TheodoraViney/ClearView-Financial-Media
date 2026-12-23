/**
 * Writes `data/archive-moved-to-cms.json`: the legacy articles that were brought into the CMS before launch,
 * as posts or as ClearView resources, so the archive leaves them out and their legacy URLs lead there.
 *
 *   bun scripts/archive/moved-to-cms.ts
 *
 * A moved article is a published post with the id `post-legacy-{legacy article id}`, or a published resource
 * whose `legacyArticleId` names it. A post's entry holds its canonical brand (its first brand, as on the post
 * page) and slug; a resource's holds `clearview` and its slug. A legacy id claimed by two documents fails the run.
 * Run it after the documents are published and before the archive release steps that read the file:
 * `scripts/archive/redirects.mjs`, `scripts/build-archive-sitemap.mjs` and `scripts/algolia/index-records.tsx`.
 */
import { writeFileSync } from 'node:fs'
import path from 'node:path'

import { createClient } from 'next-sanity'

import { isEditorialBrandKey } from '../../src/brands'
import { ARCHIVE_MOVED_TO_CMS_FILE, type ArchiveMovedToCms } from '../../src/lib/archive-moved'

const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID
const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET

if (!projectId || !dataset) {
  throw new Error('NEXT_PUBLIC_SANITY_PROJECT_ID and NEXT_PUBLIC_SANITY_DATASET must be set (bun reads .env.local)')
}

const sanity = createClient({ projectId, dataset, apiVersion: '2025-02-19', useCdn: false, perspective: 'published' })

const posts = await sanity.fetch<{ _id: string; slug: string | null; brands: string[] | null }[]>(
  `*[_type == "post" && _id match "post-legacy-*"]{_id, "slug": slug.current, brands}`,
)

const resources = await sanity.fetch<{ _id: string; legacyArticleId: number; slug: string | null }[]>(
  `*[_type == "resource" && defined(legacyArticleId)]{_id, legacyArticleId, "slug": slug.current}`,
)

const moved: ArchiveMovedToCms = {}
const claimedBy = new Map<string, string>()
const problems: string[] = []

/** Records the entry, unless another document already claims the legacy id. */
function claim(id: string, docId: string, entry: ArchiveMovedToCms[string]) {
  const other = claimedBy.get(id)

  if (other) {
    problems.push(`legacy article ${id} claimed by both ${other} and ${docId}`)
    return
  }

  claimedBy.set(id, docId)
  moved[id] = entry
}

for (const post of posts) {
  const id = /^post-legacy-(\d+)$/.exec(post._id)?.[1]
  const brand = post.brands?.find(isEditorialBrandKey)

  if (!id || !post.slug || !brand) {
    problems.push(`${post._id}: no legacy id, slug or editorial brand`)
    continue
  }

  claim(id, post._id, { brand, type: 'post', slug: post.slug })
}

for (const resource of resources) {
  if (!Number.isInteger(resource.legacyArticleId) || resource.legacyArticleId <= 0 || !resource.slug) {
    problems.push(`${resource._id}: no valid legacyArticleId or slug`)
    continue
  }

  claim(String(resource.legacyArticleId), resource._id, { brand: 'clearview', type: 'resource', slug: resource.slug })
}

if (problems.length) {
  throw new Error(`${problems.length} problems, nothing written:\n${problems.join('\n')}`)
}

const sorted = Object.fromEntries(Object.entries(moved).sort(([a], [b]) => Number(a) - Number(b)))
writeFileSync(path.join(import.meta.dirname, '../..', ARCHIVE_MOVED_TO_CMS_FILE), `${JSON.stringify(sorted, null, 2)}\n`)
const resourceCount = Object.values(sorted).filter((entry) => entry.type === 'resource').length
console.log(
  `${Object.keys(sorted).length} legacy articles moved to the CMS (${Object.keys(sorted).length - resourceCount} posts, ${resourceCount} resources) -> ${ARCHIVE_MOVED_TO_CMS_FILE}`,
)
