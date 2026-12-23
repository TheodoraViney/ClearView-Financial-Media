import { cacheLife } from 'next/cache'
import { cache } from 'react'

import { articlePageDocumentId, mostReadDocumentId, type EditorialBrandKey } from '@/brands'
import type { ArticleView } from '@/lib/article'
import { INSTANCE_MEMO_TTL_MS, instanceMemo } from '@/lib/instance-memo'

import { toMostRead } from './article-view'
import { cachedSanity, type DynamicFetchOptions } from './live'
import { loadMostReadAutoFill } from './most-read'
import { ARTICLE_PAGE_QUERY, MOST_READ_QUERY } from './queries'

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
 * The entry also holds the brand's Article page labels (ARTICLE_PAGE_QUERY). An archive article needs both on every
 * render, so one read serves both; the sidebar block reads the same entry and leaves the labels. They are read through
 * cachedSanity too, so publishing the Article page document expires the entry.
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

async function cachedArticleParts(brand: EditorialBrandKey) {
  'use cache: remote'

  const [{ view, rankingFailed }, { data: copy }] = await Promise.all([
    buildMostRead(brand, PUBLISHED),
    cachedSanity({ query: ARTICLE_PAGE_QUERY, params: { id: articlePageDocumentId(brand) }, ...PUBLISHED }),
  ])

  if (rankingFailed) {
    cacheLife({ revalidate: 15 * 60, expire: 60 * 60 })
  } else {
    cacheLife('hours')
  }

  return {
    // The list shows no images, so the entry holds none.
    mostRead: view && { title: view.title, items: view.items.map((item) => ({ ...item, image: null })) },
    copy,
  }
}

// Per request: a page with two Most read blocks reads the entry once.
const publishedArticleParts = cache(cachedArticleParts)

// An archive article and the Categories list render per request and are never stored, so an instance may keep its
// own short copy of the entry (src/lib/instance-memo.ts): crawlers walking the archive or the list otherwise read it
// on every request. A publish shows up to an hour later. Never for a prerendered page: the sidebar block also renders
// there, and such a page must read the entry itself to carry its tags and hourly life.
const instanceArticleParts = cache(instanceMemo(cachedArticleParts, { ttlMs: INSTANCE_MEMO_TTL_MS, maxEntries: 10 }))

/**
 * The brand's Most read list with no post left out, or null when no post fills it. `perRequest` says the route renders
 * per request and is never stored (the Categories list): its published read may come from the instance's copy.
 */
export async function loadMostRead(
  brand: EditorialBrandKey,
  options: DynamicFetchOptions,
  { perRequest = false }: { perRequest?: boolean } = {},
): Promise<MostReadView> {
  const published = options.perspective === 'published' && !options.stega && options.variant === undefined

  if (!published) {
    return (await buildMostRead(brand, options)).view
  }

  return (await (perRequest ? instanceArticleParts(brand) : publishedArticleParts(brand))).mostRead
}

/**
 * What an archive article takes from the CMS besides the shell, in one read: the published Most read list and the
 * Article page labels. Published only: the archive has no draft view.
 */
export function loadArchiveArticleParts(brand: EditorialBrandKey) {
  return instanceArticleParts(brand)
}
