import type { SanityClient } from '@sanity/client'

import { brandDocumentId, type EditorialBrandKey } from '@/brands'

import {
  NEWSLETTER_ARTICLES_PER_ISSUE_QUERY,
  NEWSLETTER_LATEST_POSTS_QUERY,
  NEWSLETTER_POSTS_STATE_QUERY,
  NEWSLETTER_SCHEDULED_POSTS_QUERY,
} from './queries'

/**
 * The articles a newsletter issue starts with, shared by the `newsletter-issue-by-brand` template (prefill on create),
 * Refresh articles (the document action and the button under Posts) and the check before Schedule. Studio only: all
 * run with the signed-in user's client.
 *
 * Besides published posts, an issue takes posts set with Schedule publish that go live by its send time. Until then
 * such a post exists only as a version in its scheduled release, so the issue references it weakly (see
 * postReferences) and the server builds the email from that version (src/lib/newsletter-sending.ts).
 */

// Used when Brand settings → Newsletter → Articles per issue is unset.
export const DEFAULT_ARTICLES_PER_ISSUE = 4

/** Brand settings → Newsletter → Articles per issue, or the default when unset. */
export async function fetchArticlesPerIssue(client: SanityClient, brand: EditorialBrandKey): Promise<number> {
  const value = await client.fetch(
    NEWSLETTER_ARTICLES_PER_ISSUE_QUERY,
    { brand, brandId: brandDocumentId(brand) },
    { perspective: 'published' },
  )

  // The field allows 1–20, the same cap as NEWSLETTER_LATEST_POSTS_QUERY.
  return typeof value === 'number' && value >= 1 ? Math.min(Math.floor(value), 20) : DEFAULT_ARTICLES_PER_ISSUE
}

/** A post an issue can carry. `goesLiveAt` is set for a post that is not published yet: its Schedule publish time. */
export type LatestPost = { _id: string; title: string | null; imageRef: string | null; goesLiveAt: string | null }

type ScheduledRelease = { publishAt: string; posts: Array<{ _id: string; title: string | null; imageRef?: string | null }> }

// typegen cannot type `releases::all()` (it reads them as never), so the shapes are stated here.
type PostsState = { published: string[]; scheduled: ScheduledRelease[] }

/**
 * Posts of the brand that are not published but are scheduled to go live by `until`, each with its earliest go-live
 * time. A post that is already published is left out: it counts as published, whatever changes are scheduled for it.
 */
async function fetchScheduledPosts(
  client: SanityClient,
  { brand, until, published }: { brand: EditorialBrandKey; until?: string | null; published: Set<string> },
): Promise<LatestPost[]> {
  if (!until) {
    return []
  }

  const releases = (await client.fetch(
    NEWSLETTER_SCHEDULED_POSTS_QUERY,
    { brand, until },
    { perspective: 'raw' },
  )) as unknown as ScheduledRelease[]
  const byId = new Map<string, LatestPost>()

  for (const release of releases) {
    for (const post of release.posts) {
      const current = byId.get(post._id)

      if (!published.has(post._id) && (!current || release.publishAt < (current.goesLiveAt ?? ''))) {
        byId.set(post._id, {
          _id: post._id,
          title: post.title,
          imageRef: post.imageRef ?? null,
          goesLiveAt: release.publishAt,
        })
      }
    }
  }

  // Leave out the ones that exist as published posts outside the 20 latest read below.
  const ids = [...byId.keys()]
  const live = ids.length
    ? await client.fetch(NEWSLETTER_POSTS_STATE_QUERY, { brand, ids }, { perspective: 'raw' })
    : null

  return [...byId.values()].filter((post) => !live?.published.includes(post._id))
}

/**
 * The brand's `count` latest posts by `until` (the issue's Scheduled for; now when unset), newest first: published
 * posts dated up to then, and posts set with Schedule publish that go live by then, ordered by their go-live time.
 * Fewer when the brand has fewer.
 */
export async function fetchLatestPosts(
  client: SanityClient,
  { brand, count, until }: { brand: EditorialBrandKey; count: number; until?: string | null },
): Promise<LatestPost[]> {
  const published = await client.fetch(
    NEWSLETTER_LATEST_POSTS_QUERY,
    { brand, until: until || null },
    { perspective: 'published' },
  )
  const scheduled = await fetchScheduledPosts(client, {
    brand,
    until,
    published: new Set(published.map((post) => post._id)),
  })

  const timeOf = (post: { publishedAt?: string | null; goesLiveAt?: string | null }) =>
    new Date(post.goesLiveAt ?? post.publishedAt ?? 0).getTime()

  return [
    ...published.map((post) => ({ ...post, imageRef: post.imageRef ?? null, goesLiveAt: null })),
    ...scheduled,
  ]
    .sort((a, b) => timeOf(b) - timeOf(a))
    .slice(0, count)
    .map(({ _id, title, imageRef, goesLiveAt }) => ({ _id, title, imageRef, goesLiveAt }))
}

/** The articles Refresh articles puts in an issue: Brand settings' count of the latest posts up to `until`. */
export async function fetchIssueArticles(
  client: SanityClient,
  { brand, until }: { brand: EditorialBrandKey; until?: string | null },
): Promise<LatestPost[]> {
  const count = await fetchArticlesPerIssue(client, brand)

  return fetchLatestPosts(client, { brand, count, until })
}

/** Posts set with Schedule publish that go live by `until` and are not among `exclude` (the issue's posts). */
export async function fetchScheduledPostsToAdd(
  client: SanityClient,
  { brand, until, exclude }: { brand: EditorialBrandKey; until?: string | null; exclude: string[] },
): Promise<LatestPost[]> {
  const posts = await fetchScheduledPosts(client, { brand, until, published: new Set(exclude) })

  return posts.sort((a, b) => (a.goesLiveAt ?? '').localeCompare(b.goesLiveAt ?? ''))
}

/**
 * Where each post of an issue stands: published, scheduled to go live at a time, or neither (a draft, deleted, or
 * removed from the brand). Keyed by post id.
 */
export type PostState = { status: 'published' } | { status: 'scheduled'; goesLiveAt: string } | { status: 'missing' }

export async function fetchPostsState(
  client: SanityClient,
  { brand, ids }: { brand: EditorialBrandKey; ids: string[] },
): Promise<Map<string, PostState & { title?: string | null }>> {
  const result = new Map<string, PostState & { title?: string | null }>()

  if (ids.length === 0) {
    return result
  }

  const state = (await client.fetch(
    NEWSLETTER_POSTS_STATE_QUERY,
    { brand, ids },
    { perspective: 'raw' },
  )) as unknown as PostsState
  const published = new Set(state.published)

  for (const id of ids) {
    if (published.has(id)) {
      result.set(id, { status: 'published' })
    }
  }

  for (const release of state.scheduled) {
    for (const post of release.posts) {
      const current = result.get(post._id)

      if (!current || (current.status === 'scheduled' && release.publishAt < current.goesLiveAt)) {
        result.set(post._id, { status: 'scheduled', goesLiveAt: release.publishAt, title: post.title })
      }
    }
  }

  for (const id of ids) {
    if (!result.has(id)) {
      result.set(id, { status: 'missing' })
    }
  }

  return result
}

const UK_DATE_TIME: Intl.DateTimeFormatOptions = { timeZone: 'Europe/London', dateStyle: 'full', timeStyle: 'short' }

/** "Monday 22 December 2026 at 08:00 (UK time)". */
export function ukDateTimeLabel(value: string): string {
  return `${new Date(value).toLocaleString('en-GB', UK_DATE_TIME)} (UK time)`
}

/** "up to Monday 22 December 2026 at 08:00 (UK time)" for an issue's Scheduled for, "up to now" when unset. */
export function sendTimeLabel(until: string | null | undefined): string {
  const date = until ? new Date(until) : null

  if (!date || Number.isNaN(date.getTime())) {
    return 'up to now'
  }

  return `up to ${ukDateTimeLabel(until!)}`
}

function randomKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Items of the issue's `posts` array: one weak reference per post (the field is weak, see the schema), each with its
 * own `_key`. Weak for every post, so a post set with Schedule publish can be held before it goes live.
 */
export const postReferences = (posts: Array<Pick<LatestPost, '_id'>>) =>
  posts.map((post) => ({ _type: 'reference' as const, _ref: post._id, _key: randomKey(), _weak: true }))
