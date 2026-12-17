import { isEditorialBrandKey } from '@/brands'
import { MostRead } from '@/components/sections/MostRead'
import type { DynamicFetchOptions } from '@/sanity/live'
import { loadMostRead } from '@/sanity/most-read-cache'

import type { BlockProps } from './types'

/**
 * Most read in a Two columns sidebar, 300px wide, sticking 32px under the header on desktop. It loads its own list, as
 * the article page does: the brand's Most read document (title and picks), filled with the latest posts, no post
 * left out (one cache entry per brand, src/sanity/most-read-cache.ts). ClearView has no posts, so the block renders
 * nothing there (the Studio flags it).
 */
export async function MostReadSidebar({ brand, options }: BlockProps<'mostReadSidebar'> & { options: DynamicFetchOptions }) {
  if (!isEditorialBrandKey(brand)) {
    return null
  }

  const view = await loadMostRead(brand, options)

  return view ? (
    <div className="w-75 max-w-full header:sticky header:top-rail">
      <MostRead title={view.title} items={view.items} />
    </div>
  ) : null
}
