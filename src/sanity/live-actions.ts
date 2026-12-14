'use server'

import { revalidateTag } from 'next/cache'
import { draftMode } from 'next/headers'
import { parseTags } from 'next-sanity/live'

// The dataset-wide sync tag. Sanity Live sends it with every event, and none of our queries carries it, so
// revalidating it never expires anything. A fixed value because the action cannot know at runtime which tags
// the cached queries hold; it changes only with the project or dataset.
const DATASET_SYNC_TAG = 'sanity:s1:nesGog'

/**
 * Sanity Live action for readers (`<SanityLive includeDrafts={false}>`).
 *
 * Same as next-sanity's default action, minus the `'refresh'` return: an open tab no longer calls
 * `router.refresh()`, so it does not re-render and re-prefetch every link on screen against entries that were
 * just marked stale. Stale entries refresh on the next visit. Draft mode keeps next-sanity's own `'refresh'`.
 */
export async function expireSanityTags(unsafeTags: unknown): Promise<void | 'refresh'> {
  if ((await draftMode()).isEnabled) return 'refresh'

  const tags = parseTags(unsafeTags).tags.filter((tag) => tag !== DATASET_SYNC_TAG)
  for (const tag of tags) revalidateTag(tag, 'max')
  console.log(`<SanityLive /> revalidated tags: ${tags.join(', ')}`)
}
