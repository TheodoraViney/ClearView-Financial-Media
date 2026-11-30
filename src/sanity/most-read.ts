import { stegaClean } from 'next-sanity'

import { EDITORIAL_BRAND_KEYS, type EditorialBrandKey } from '@/brands'
import { MOST_READ_COUNT } from '@/lib/article-copy'
import { mostViewedSlugs } from '@/lib/ga4-most-viewed'

import { cachedSanity, type DynamicFetchOptions } from './live'
import {
  MOST_READ_GROUP_LATEST_QUERY,
  MOST_READ_GROUP_VIEWED_QUERY,
  MOST_READ_LATEST_QUERY,
  MOST_READ_VIEWED_QUERY,
} from './queries'

/** Posts in the order of `slugs` (GA's ranking), dropping slugs that resolved to no post. */
function inSlugOrder<T extends { slug: string | null }>(slugs: string[], posts: T[] | null): T[] {
  const bySlug = new Map((posts ?? []).map((post) => [stegaClean(post.slug), post]))

  return slugs.flatMap((slug) => bySlug.get(slug) ?? [])
}

/** The viewed posts first, then the latest, each post once. */
function viewedThenLatest<T extends { _id: string }>(viewed: T[], latest: T[] | null): T[] {
  const byId = new Map<string, T>()

  for (const post of [...viewed, ...(latest ?? [])]) {
    if (!byId.has(post._id)) {
      byId.set(post._id, post)
    }
  }

  return [...byId.values()]
}

/*
 * Most read's auto source: the posts that fill the places the editor's picks leave empty. The brand's most viewed
 * posts over the last 30 days (GA4, `mostViewedSlugs`), then its latest posts. The adapter merges the list after the
 * picks, without duplicates and without the article being read.
 */
export async function mostReadAutoFill({
  brand,
  slug,
  ...options
}: { brand: EditorialBrandKey; slug: string } & DynamicFetchOptions) {
  const [slugs, { data: latest }] = await Promise.all([
    mostViewedSlugs([brand]),
    cachedSanity({
      query: MOST_READ_LATEST_QUERY,
      // Enough for a full list even when every pick is among the latest.
      params: { brand, slug, limit: MOST_READ_COUNT * 2 },
      ...options,
    }),
  ])

  if (slugs.length === 0) {
    return latest ?? []
  }

  const { data: viewed } = await cachedSanity({
    query: MOST_READ_VIEWED_QUERY,
    params: { brand, slug, slugs },
    ...options,
  })

  return viewedThenLatest(inSlugOrder(slugs, viewed), latest)
}

export type MostReadAutoFill = Awaited<ReturnType<typeof mostReadAutoFill>>

/*
 * Most read on a ClearView page (the research report sidebar). ClearView runs no posts of its own, so the list is the
 * group's: the three publications' most viewed posts (GA4), then their latest, MOST_READ_COUNT of them, as many as the
 * design shows. No editor picks.
 */
export async function mostReadGroupFill(options: DynamicFetchOptions) {
  const brands = [...EDITORIAL_BRAND_KEYS]
  const [slugs, { data: latest }] = await Promise.all([
    mostViewedSlugs(brands),
    // Enough for a full list even when the most viewed are among the latest.
    cachedSanity({ query: MOST_READ_GROUP_LATEST_QUERY, params: { brands, limit: MOST_READ_COUNT * 2 }, ...options }),
  ])

  if (slugs.length === 0) {
    return (latest ?? []).slice(0, MOST_READ_COUNT)
  }

  const { data: viewed } = await cachedSanity({
    query: MOST_READ_GROUP_VIEWED_QUERY,
    params: { brands, slugs },
    ...options,
  })

  return viewedThenLatest(inSlugOrder(slugs, viewed), latest).slice(0, MOST_READ_COUNT)
}

export type MostReadGroupFill = Awaited<ReturnType<typeof mostReadGroupFill>>
