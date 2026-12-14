import { revalidateTag } from 'next/cache'

// The dataset-wide sync tag. Sanity sends it with every event, and none of our queries carries it, so revalidating it
// never expires anything. A fixed value because it cannot be read at runtime; it changes only with the project or
// dataset.
const DATASET_SYNC_TAG = 'sanity:s1:nesGog'

/**
 * Marks the cache entries that carry these Sanity sync tags stale (`sanity:`-prefixed, as sanityFetch tags them).
 * Shared by the readers' Sanity Live action and the Sanity Function's route, so both expire the same way: `max`, the
 * next visit gets the stale copy once and refreshes it in the background. Returns the tags it expired.
 */
export function expireSyncTags(tags: readonly string[]): string[] {
  const expired = [...new Set(tags)].filter((tag) => tag !== DATASET_SYNC_TAG)

  for (const tag of expired) revalidateTag(tag, 'max')

  return expired
}
