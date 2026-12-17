import { cacheLife } from 'next/cache'
import { cache } from 'react'

import { mostReadDocumentId, type EditorialBrandKey } from '@/brands'
import type { ArticleView } from '@/lib/article'

import { toMostRead } from './article-view'
import { cachedSanity, type DynamicFetchOptions } from './live'
import { loadMostReadAutoFill } from './most-read'
import { MOST_READ_QUERY } from './queries'

/*
 * Most read where no post is being read (an archive article, the sidebar block), cached as the list the page shows
 * rather than as its sources. The list is built from four cached reads (the brand's Most read document, GA's ranking,
 * the most viewed posts, the latest posts) and is the same on every such page of a brand, while each read of a cache
 * entry is billed per render. Published reads therefore keep one entry per brand, `use cache: remote` like cachedSanity
 * (src/sanity/live.ts), and the four are read inside it only when that entry is missing or due.
 *
 * - Publishes: the Most read document is read through cachedSanity, whose Sanity sync tags carry over to this entry,
 *   so publishing the document or a post it picks expires the list through Sanity Live as before. The auto source
 *   carries no tags, as before: it follows time, not publishes (src/sanity/most-read.ts).
 * - Time: the entry is rebuilt hourly from its sources, which keep their own day, so GA's ranking and the latest posts
 *   reach the list at most an hour later than they reach the sources. An explicit cacheLife is needed here: without
 *   one the entry would take the shortest life among its sources.
 * - A GA failure is an empty ranking kept for 15 minutes in its own entry; the list built from it lives as briefly, so
 *   the latest-posts fallback does not outlast the failure.
 *
 * Draft mode and any other perspective read the sources directly and build the same list, so editors keep live updates
 * and click-to-edit (stega) as before. A post page does not use this entry: it leaves the post being read out.
 */

export type MostReadView = ArticleView['mostRead']

const PUBLISHED: DynamicFetchOptions = { perspective: 'published', stega: false }

async function buildMostRead(brand: EditorialBrandKey, options: DynamicFetchOptions) {
  const [{ data: mostRead }, { fill, rankingFailed }] = await Promise.all([
    cachedSanity({ query: MOST_READ_QUERY, params: { brand, id: mostReadDocumentId(brand) }, ...options }),
    // No post is being read, so no slug: none is left out.
    loadMostReadAutoFill({ brand, ...options }),
  ])

  return { view: toMostRead(null, mostRead, fill, brand), rankingFailed }
}

async function cachedMostRead(brand: EditorialBrandKey): Promise<MostReadView> {
  'use cache: remote'

  const { view, rankingFailed } = await buildMostRead(brand, PUBLISHED)

  if (rankingFailed) {
    cacheLife({ revalidate: 15 * 60, expire: 60 * 60 })
  } else {
    cacheLife('hours')
  }

  // The list shows no images, so the entry holds none.
  return view && { title: view.title, items: view.items.map((item) => ({ ...item, image: null })) }
}

// Per request: a page with two Most read blocks reads the entry once.
const publishedMostRead = cache(cachedMostRead)

/** The brand's Most read list with no post left out, or null when no post fills it. */
export async function loadMostRead(brand: EditorialBrandKey, options: DynamicFetchOptions): Promise<MostReadView> {
  const published = options.perspective === 'published' && !options.stega && options.variant === undefined

  return published ? publishedMostRead(brand) : (await buildMostRead(brand, options)).view
}
