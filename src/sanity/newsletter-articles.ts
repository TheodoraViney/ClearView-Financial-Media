import type { SanityClient } from '@sanity/client'

import { brandDocumentId, type EditorialBrandKey } from '@/brands'

import { NEWSLETTER_ARTICLES_PER_ISSUE_QUERY, NEWSLETTER_LATEST_POSTS_QUERY } from './queries'

/**
 * The articles a newsletter issue starts with, shared by the `newsletter-issue-by-brand` template (prefill on create),
 * Refresh articles (the document action and the button under Posts) and the check before Schedule. Studio only: all
 * run with the signed-in user's client.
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

export type LatestPost = { _id: string; title: string | null; imageRef: string | null }

/**
 * The brand's `count` latest published posts dated up to `until` (the issue's Scheduled for; now when unset), newest
 * first. Fewer when the brand has fewer.
 */
export async function fetchLatestPosts(
  client: SanityClient,
  { brand, count, until }: { brand: EditorialBrandKey; count: number; until?: string | null },
): Promise<LatestPost[]> {
  const posts = await client.fetch(
    NEWSLETTER_LATEST_POSTS_QUERY,
    { brand, until: until || null },
    { perspective: 'published' },
  )

  return posts.slice(0, count)
}

/** The articles Refresh articles puts in an issue: Brand settings' count of the latest posts up to `until`. */
export async function fetchIssueArticles(
  client: SanityClient,
  { brand, until }: { brand: EditorialBrandKey; until?: string | null },
): Promise<LatestPost[]> {
  const count = await fetchArticlesPerIssue(client, brand)

  return fetchLatestPosts(client, { brand, count, until })
}

/** "up to Monday 22 December 2026 at 08:00 (UK time)" for an issue's Scheduled for, "up to now" when unset. */
export function sendTimeLabel(until: string | null | undefined): string {
  const date = until ? new Date(until) : null

  if (!date || Number.isNaN(date.getTime())) {
    return 'up to now'
  }

  const text = date.toLocaleString('en-GB', { timeZone: 'Europe/London', dateStyle: 'full', timeStyle: 'short' })

  return `up to ${text} (UK time)`
}

function randomKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Items of the issue's `posts` array: one reference per post id, each with its own `_key`. */
export const postReferences = (ids: string[]) =>
  ids.map((id) => ({ _type: 'reference' as const, _ref: id, _key: randomKey() }))
