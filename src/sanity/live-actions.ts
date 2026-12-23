'use server'

import { draftMode } from 'next/headers'
import { parseTags } from 'next-sanity/live'

import { expireSyncTags } from './sync-tags'

/**
 * Sanity Live action for readers (`<SanityLive includeDrafts={false}>`).
 *
 * Same as next-sanity's default action, minus the `'refresh'` return: an open tab no longer calls
 * `router.refresh()`, so it does not re-render and re-prefetch every link on screen against entries that were
 * just marked stale. Stale entries refresh on the next visit. Draft mode keeps next-sanity's own `'refresh'`.
 *
 * Mounted for readers on preview deployments and local dev only. On Production the Sanity Function
 * (functions/invalidate-tags, /api/revalidate-tags) expires the same tags and readers open no Live connection.
 */
export async function expireSanityTags(unsafeTags: unknown): Promise<void | 'refresh'> {
  if ((await draftMode()).isEnabled) return 'refresh'

  const tags = expireSyncTags(parseTags(unsafeTags).tags)
  console.log(`<SanityLive /> revalidated tags: ${tags.join(', ')}`)
}
