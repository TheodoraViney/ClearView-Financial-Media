import { PostCards as PostCardsSection, type PostCardItem } from '@/components/sections/PostCards'
import { toHeading } from '@/sanity/heading'
import type { DynamicFetchOptions } from '@/sanity/live'
import { fetchPostIndex, postCardsFill } from '@/sanity/post-index'

import { cardLabel, picksThenFill, toLinkProps, withHref } from './post-card'
import type { BlockProps } from './types'

/** News Analysis shows the latest three (design); POST_CARDS_COUNT in the schema. */
const COUNT = 3

/** `options` are the route's fetch options, for the brand's post index the fill comes from. */
export async function PostCards({ block, brand, options }: BlockProps<'postCards'> & { options: DynamicFetchOptions }) {
  const latest = postCardsFill(await fetchPostIndex(brand, options), brand, block.categoryId, block.pickIds)
  const items = picksThenFill(withHref(block.posts, brand), withHref(latest, brand), COUNT).map(
    (post): PostCardItem => ({
      key: post._id,
      href: post.href,
      title: post.title ?? '',
      ...cardLabel(post),
      summary: post.excerpt ?? null,
    }),
  )

  return <PostCardsSection heading={toHeading(block.heading)} link={toLinkProps(block.link, brand)} items={items} />
}
