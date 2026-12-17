import type { ClientReturn, QueryParams } from '@sanity/client'
import { stegaClean, type StegaBranded } from 'next-sanity'

import { EDITORIAL_BRAND_KEYS, type EditorialBrandKey } from '@/brands'
import { MOST_READ_COUNT } from '@/lib/article-copy'
import { mostViewedRanking, previewMostViewedSlugs, type MostViewedRanking } from '@/lib/ga4-most-viewed'

import { cachedSanity, cachedSanityByTime, type DynamicFetchOptions } from './live'
import {
  MOST_READ_GROUP_LATEST_QUERY,
  MOST_READ_GROUP_VIEWED_QUERY,
  MOST_READ_LATEST_QUERY,
  MOST_READ_VIEWED_QUERY,
} from './queries'

// Enough for a full list even when every editor pick, or every most viewed post, is among the latest.
const FILL_COUNT = MOST_READ_COUNT * 2
// One more than needed, for the article being read.
const LATEST_LIMIT = FILL_COUNT + 1
// GA's ranking is resolved to posts this many slugs at a time, from the top, until the list is covered.
const VIEWED_STEP = FILL_COUNT * 2

/*
 * The auto source's queries. Published: one entry per brand, refreshed once a day, not on publishes
 * (cachedSanityByTime), so new posts reach Most read within a day. Draft mode keeps the live path, so previews behave
 * as on every other list.
 */
async function fetchFill<const Q extends string>(
  query: Q,
  params: QueryParams,
  options: DynamicFetchOptions,
): Promise<StegaBranded<ClientReturn<Q, unknown>>> {
  if (options.perspective === 'published' && !options.stega) {
    // Clean data is a valid branded value: there is simply no stega in it.
    return (await cachedSanityByTime(query, params, 'days')) as StegaBranded<ClientReturn<Q, unknown>>
  }

  const { data } = await cachedSanity({ query, params, ...options })

  return data
}

/** GA's most viewed slugs: the readers' shared copy, or in draft mode the preview copy, so a preview never calls GA per render. */
async function rankingFor(brands: EditorialBrandKey[], options: DynamicFetchOptions): Promise<MostViewedRanking> {
  return options.perspective === 'published' && !options.stega
    ? mostViewedRanking(brands)
    : { slugs: await previewMostViewedSlugs(brands), failed: false }
}

export async function mostViewedFor(brands: EditorialBrandKey[], options: DynamicFetchOptions): Promise<string[]> {
  return (await rankingFor(brands, options)).slugs
}

/** GA's ranking sorted for the query: the query ignores the order, so the same slugs share one cache entry. */
const sortedSlugs = (slugs: string[]) => [...slugs].sort()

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
 * The brand's most viewed posts in GA's order, as many as the auto source can use. GA ranks up to 100 slugs and the
 * list takes LATEST_LIMIT posts at most, so only the top of the ranking is asked for: the query's entry stays small and
 * its key changes only when the top of the ranking does. A slug may resolve to no post on the brand (unpublished,
 * renamed), so the next step is asked for while posts are missing; the result is the same as resolving every slug.
 */
async function viewedInRankOrder(brand: EditorialBrandKey, slugs: string[], options: DynamicFetchOptions) {
  const viewed: Awaited<ReturnType<typeof fetchFill<typeof MOST_READ_VIEWED_QUERY>>> = []

  for (let start = 0; start < slugs.length && viewed.length < LATEST_LIMIT; start += VIEWED_STEP) {
    const step = slugs.slice(start, start + VIEWED_STEP)

    viewed.push(...inSlugOrder(step, await fetchFill(MOST_READ_VIEWED_QUERY, { brand, slugs: sortedSlugs(step) }, options)))
  }

  return viewed
}

/** mostReadAutoFill, with whether GA's ranking could not be read (the list is then the latest posts only). */
export async function loadMostReadAutoFill({
  brand,
  slug,
  ...options
}: { brand: EditorialBrandKey; slug?: string } & DynamicFetchOptions) {
  const [ranking, latest] = await Promise.all([
    rankingFor([brand], options),
    fetchFill(MOST_READ_LATEST_QUERY, { brand, limit: LATEST_LIMIT }, options),
  ])
  const viewed = await viewedInRankOrder(brand, ranking.slugs, options)

  return { fill: toAutoFill(ranking.slugs, viewed, latest, slug), rankingFailed: ranking.failed }
}

/*
 * Most read's auto source: the posts that fill the places the editor's picks leave empty. The brand's most viewed
 * posts over the last 30 days (GA4, `mostViewedRanking`), then its latest posts. The article being read (`slug`, none
 * on an archive page or a sidebar block) is left out here, not in the query, so every page of a brand shares one cache
 * entry. The adapter merges the list after the picks, without duplicates.
 */
export async function mostReadAutoFill(args: { brand: EditorialBrandKey; slug?: string } & DynamicFetchOptions) {
  return (await loadMostReadAutoFill(args)).fill
}

/** The `$limit` and `$slugs` of the auto source's queries for GA's ranking `slugs`. */
export function autoFillParams(slugs: string[]) {
  return { limit: LATEST_LIMIT, slugs: sortedSlugs(slugs) }
}

/** The auto source from its two queries' posts: the viewed in GA's order, then the latest, without the article `slug`. */
export function toAutoFill<T extends { _id: string; slug: string | null }>(
  slugs: string[],
  viewed: T[] | null,
  latest: T[] | null,
  slug?: string,
): T[] {
  return viewedThenLatest(inSlugOrder(slugs, viewed), latest)
    .filter((post) => !slug || stegaClean(post.slug) !== slug)
    .slice(0, FILL_COUNT)
}

export type MostReadAutoFill = Awaited<ReturnType<typeof mostReadAutoFill>>

/*
 * Most read on a ClearView page (the research report sidebar). ClearView runs no posts of its own, so the list is the
 * group's: the three publications' most viewed posts (GA4), then their latest, MOST_READ_COUNT of them, as many as the
 * design shows. No editor picks.
 */
export async function mostReadGroupFill(options: DynamicFetchOptions) {
  const brands = [...EDITORIAL_BRAND_KEYS]
  const [slugs, latest] = await Promise.all([
    mostViewedFor(brands, options),
    fetchFill(MOST_READ_GROUP_LATEST_QUERY, { brands, limit: FILL_COUNT }, options),
  ])

  if (slugs.length === 0) {
    return (latest ?? []).slice(0, MOST_READ_COUNT)
  }

  const viewed = await fetchFill(MOST_READ_GROUP_VIEWED_QUERY, { brands, slugs: sortedSlugs(slugs) }, options)

  return viewedThenLatest(inSlugOrder(slugs, viewed), latest).slice(0, MOST_READ_COUNT)
}

export type MostReadGroupFill = Awaited<ReturnType<typeof mostReadGroupFill>>
