import { stegaClean, type StegaBranded } from 'next-sanity'
import { cache } from 'react'

import type { BrandKey } from '@/brands'

import { cachedSanity, type DynamicFetchOptions } from './live'
import { POST_INDEX_QUERY } from './queries'
import type { POST_INDEX_QUERY_RESULT } from './types'

/*
 * The brand's post index (POST_INDEX_QUERY): one cached result per brand from which every automatic post list takes
 * its items, instead of each list running its own query over the whole post type inside its page's or article's cache
 * entry. Such a query carries the tag of the whole post type, so any post publish expired every page and article that
 * held one; now a publish expires the four index entries, and the pages and articles keep their own entries.
 *
 * Each function below mirrors one fill query in fragments.ts (the `*_FILL` constants, which the Studio panel "Shown
 * automatically now" still runs): the same conditions on the same newest-first order, the same picks skipped, the
 * same maximum. The index holds the newest posts only, so a list is exact while the index has enough candidates:
 * - `latest` (30): the most an unfiltered list reads is Top stories, six places with up to six picks skipped (12);
 *   News in Brief 6 + 6, Weekly Roundup 4 + 4, Top Picks 3 + 3 unsponsored posts;
 * - `byCategory` (10 per category): News Analysis and the Explore posts card show three with up to three picks, and
 *   Recommended three with up to three picks and the article itself (7).
 * The pick limits are the Studio's validation; picks beyond them only shorten a fill, never show a wrong post.
 */

type Index = StegaBranded<POST_INDEX_QUERY_RESULT>
export type IndexPost = Index['latest'][number]
export type IndexSponsoredPost = NonNullable<Index['sponsored']>

export type PostIndex = {
  latest: IndexPost[]
  byCategory: Map<string, IndexPost[]>
  sponsored: IndexSponsoredPost | null
}

/** The index from POST_INDEX_QUERY's result, also read as part of the post page's draft-mode query. */
export function toPostIndex(data: Index): PostIndex {
  return {
    latest: data.latest,
    byCategory: new Map(data.byCategory.map((group) => [stegaClean(group._id), group.posts])),
    sponsored: data.sponsored,
  }
}

// One fetch per render however many blocks read it: React's request cache in front of the app's cache boundary.
const fetchIndex = cache(
  async (brand: BrandKey, perspective: DynamicFetchOptions['perspective'], variant: string | undefined, stega: boolean) => {
    const { data } = await cachedSanity({ query: POST_INDEX_QUERY, params: { brand }, perspective, variant, stega })

    return toPostIndex(data)
  },
)

/** The brand's post index in the route's perspective: published for readers, drafts with stega in draft mode. */
export function fetchPostIndex(brand: BrandKey, options: DynamicFetchOptions): Promise<PostIndex> {
  return fetchIndex(brand, options.perspective, options.variant, options.stega)
}

const clean = (value: string | null | undefined) => stegaClean(value) ?? null

const cleanIds = (ids: (string | null)[] | null | undefined) => new Set((ids ?? []).flatMap((id) => (id ? [stegaClean(id)] : [])))

/** `$brand in brands`: the publication lists' rule, stricter than the index's (no post runs on ClearView). */
const runsOn = (post: IndexPost, brand: BrandKey) => (post.brands ?? []).some((key) => stegaClean(key) === brand)

/** The first `max` posts of `posts` (newest first) that pass `test` and are not among `skip`. */
function firstOf(posts: IndexPost[], skip: Set<string>, max: number, test: (post: IndexPost) => boolean = () => true) {
  const result: IndexPost[] = []

  for (const post of posts) {
    if (result.length === max) {
      break
    }

    if (!skip.has(post._id) && test(post)) {
      result.push(post)
    }
  }

  return result
}

/** The category's newest posts on the brand (`postListFill` with `category._ref == ^.category._ref`). */
function ofCategory(index: PostIndex, categoryId: string | null | undefined, brand: BrandKey, skip: Set<string>, max: number) {
  const id = clean(categoryId)

  return id ? firstOf(index.byCategory.get(id) ?? [], skip, max, (post) => runsOn(post, brand)) : []
}

/** Top stories (TOP_STORIES_FILL): the newest posts, every editorial post on ClearView, picks skipped. */
export function topStoriesFill(index: PostIndex, pickIds: (string | null)[] | null | undefined): IndexPost[] {
  return firstOf(index.latest, cleanIds(pickIds), 6)
}

/** News Analysis (POST_LIST_FILL): the brand's newest posts of the block's category. */
export function postCardsFill(index: PostIndex, brand: BrandKey, categoryId: string | null | undefined, pickIds: (string | null)[] | null | undefined) {
  return ofCategory(index, categoryId, brand, cleanIds(pickIds), 6)
}

/** News in Brief (POST_BRIEFS_FILL): the brand's newest posts. */
export function postBriefsFill(index: PostIndex, brand: BrandKey, pickIds: (string | null)[] | null | undefined) {
  return firstOf(index.latest, cleanIds(pickIds), 6, (post) => runsOn(post, brand))
}

/** Weekly Roundup (WEEKLY_ROUNDUP_FILL): the brand's newest posts. */
export function weeklyRoundupFill(index: PostIndex, brand: BrandKey, pickIds: (string | null)[] | null | undefined) {
  return firstOf(index.latest, cleanIds(pickIds), 8, (post) => runsOn(post, brand))
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Top Picks (TOP_PICKS_FILL_RECENT, then TOP_PICKS_FILL_OLDER): the brand's unsponsored posts of the seven days before
 * `today` (the UK date), then older ones, six of each. A post without a date is in neither, as in GROQ.
 */
export function topPicksFill(index: PostIndex, brand: BrandKey, today: string, pickIds: (string | null)[] | null | undefined) {
  const skip = cleanIds(pickIds)
  const since = Date.parse(`${today}T00:00:00Z`) - WEEK_MS
  const time = (post: IndexPost) => {
    const value = Date.parse(clean(post.publishedAt) ?? '')

    return Number.isNaN(value) ? null : value
  }
  const tier = (recent: boolean) => (post: IndexPost) => {
    const at = time(post)

    return runsOn(post, brand) && !post.sponsored && at !== null && (at >= since) === recent
  }

  return [...firstOf(index.latest, skip, 6, tier(true)), ...firstOf(index.latest, skip, 6, tier(false))]
}

/** An Explore posts card (EXPLORE_POSTS_FILL): the brand's newest posts of the card's category. */
export function explorePostsFill(index: PostIndex, brand: BrandKey, categoryId: string | null | undefined, pickIds: (string | null)[] | null | undefined) {
  return ofCategory(index, categoryId, brand, cleanIds(pickIds), 6)
}

/** Recommended under an article: the brand's newest posts of its category, the article and its picks skipped. */
export function recommendedFill(
  index: PostIndex,
  brand: BrandKey,
  post: { _id: string; categoryId: string | null; recommendedIds: (string | null)[] },
) {
  const skip = cleanIds(post.recommendedIds)

  skip.add(post._id)

  return ofCategory(index, post.categoryId, brand, skip, 3)
}

/**
 * Sponsored content: the picked post while it is published, has a slug, still has a sponsor and runs on the brand
 * (every editorial brand on ClearView), else nothing; with no pick, the brand's newest sponsored post.
 */
export function sponsoredPost<T extends IndexSponsoredPost>(
  index: PostIndex,
  brand: BrandKey,
  block: { hasPick: boolean | null; pick: T | null },
): T | IndexSponsoredPost | null {
  if (!block.hasPick) {
    return index.sponsored
  }

  const pick = block.pick
  const onBrand = brand === 'clearview' || (pick?.brands ?? []).some((key) => stegaClean(key) === brand)

  return pick && pick.slug !== null && pick.hasSponsor && onBrand ? pick : null
}
