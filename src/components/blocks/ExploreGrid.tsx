import { stegaClean } from 'next-sanity'

import { BRANDS, showsListMeta } from '@/brands'
import { ExploreGrid as ExploreGridSection, type ExploreCard } from '@/components/sections/ExploreGrid'
import { iconMap, type IconName } from '@/components/ui/Icon'
import type { DestinationCardItem } from '@/components/ui/DestinationCard'
import { formatMediumDate } from '@/lib/dates'
import { sharedRecordHref } from '@/lib/links'
import { toHeading } from '@/sanity/heading'
import type { DynamicFetchOptions } from '@/sanity/live'
import { explorePostsFill, fetchPostIndex, type PostIndex } from '@/sanity/post-index'

import { isSource, recordMeta } from './Highlights'
import { picksThenFill, postHref, toLinkProps } from './post-card'
import type { BlockProps } from './types'

/** Items per card when its count is empty, and the most: EXPLORE_CARD_ITEM_MAX in the schema. */
const MAX_ITEMS = 3

type Card = NonNullable<BlockProps<'exploreGrid'>['block']['cards']>[number]
type Item = NonNullable<NonNullable<Card['items']>[number]>

const SOURCE_TYPES = {
  posts: 'post',
  awards: 'awardsProgramme',
  events: 'conferenceEvent',
  research: 'resource',
} as const

const isIcon = (value: string | null | undefined): value is IconName => Boolean(value) && Object.hasOwn(iconMap, value!)

function itemCount(count: number | null | undefined): number {
  const value = stegaClean(count)

  return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? Math.min(value, MAX_ITEMS) : MAX_ITEMS
}

/**
 * One card item. Posts: title and date only. Awards, events and research: the sidebar's meta rule
 * with the publication date style ("18 Nov 2026 | Dubai").
 */
function toItem(item: Item, card: Card, brand: BlockProps<'exploreGrid'>['brand'], today: string): DestinationCardItem | null {
  if (item._type === 'post') {
    const date = showsListMeta(brand, 'posts') ? formatMediumDate(stegaClean(item.publishedAt)) : null

    return { key: item._id, title: item.title ?? '', href: postHref(item, brand), meta: date ? [date] : [] }
  }

  const source = stegaClean(card.source)

  if (!isSource(source)) {
    return null
  }

  return {
    key: item._id,
    title: item.title ?? '',
    href: sharedRecordHref(item._type, item.slug, brand),
    meta:
      source === 'events' || showsListMeta(brand, source) ? recordMeta(item, source, card.deadlineLabel, today, 'short') : [],
  }
}

function toCard(card: Card, brand: BlockProps<'exploreGrid'>['brand'], today: string, index: PostIndex): ExploreCard {
  const source = stegaClean(card.source)
  const type = source && Object.hasOwn(SOURCE_TYPES, source) ? SOURCE_TYPES[source as keyof typeof SOURCE_TYPES] : null
  // Picks of another type than the card's source (validation bypassed, source changed) are dropped.
  const ofType = (items: (Item | null)[] | null | undefined) =>
    (items ?? []).filter((item): item is Item => item !== null && item._type === type)
  const icon = stegaClean(card.icon)
  // The posts source fills from the brand's post index; the other sources' fill comes with the page.
  const fill: (Item | null)[] | null =
    source === 'posts' ? explorePostsFill(index, brand, card.categoryId, card.pickIds) : (card.fill as (Item | null)[] | null)

  return {
    key: card._key,
    heading: toHeading(card.heading),
    icon: isIcon(icon) ? icon : null,
    items: picksThenFill(ofType(card.items), ofType(fill), itemCount(card.count))
      .map((item) => toItem(item, card, brand, today))
      .filter((item): item is DestinationCardItem => item !== null),
    button: toLinkProps(card.button, brand),
  }
}

/**
 * `today` is the UK date the page query ran with, for the awards meta rule (open nominations show the deadline).
 * A card with no items (no picks and an empty fill) is hidden and the remaining cards take its place.
 * `options` are the route's fetch options, for the brand's post index the posts cards fill from.
 */
export async function ExploreGrid({
  block,
  brand,
  today,
  options,
}: BlockProps<'exploreGrid'> & { today: string; options: DynamicFetchOptions }) {
  const index = await fetchPostIndex(brand, options)

  return (
    <ExploreGridSection
      // Screen-reader name only; the section has no visible heading (design).
      label={`Explore ${BRANDS[brand].title}`}
      cards={(block.cards ?? []).map((card) => toCard(card, brand, today, index)).filter((card) => card.items.length > 0)}
    />
  )
}
