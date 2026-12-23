/**
 * What the site fills automatically into a block's empty pick places, for the Studio panel "Shown automatically now"
 * (src/sanity/components/auto-fill-picks-input.tsx).
 *
 * Mirrors the site exactly:
 * - the fill GROQ is the site's own (`*_FILL` / `RECORD_FILL_BRANCHES` from fragments.ts), run with the same `$brand`
 *   (the page brand) and `$today` (UK date) and the block as `^`: `$block{ ... }` makes the block value the parent
 *   scope, as it is when the site projects the page's blocks. The site takes its post fills from the brand's post
 *   index instead (src/sanity/post-index.ts), whose functions mirror these queries condition for condition;
 * - picks are dereferenced in the same (published) perspective and through the site's brand filter, so a pick that is
 *   not published, or no longer on the page brand, frees its place;
 * - counts and the picks-then-fill merge are the site's (schema constants, src/lib/picks.ts).
 */
import { AWARDS_PROGRAMME_PAGE_ID } from '@/brands'
import {
  OPEN_PROGRAMMES_PINS,
  openProgrammeEditions,
  OTHER_PROGRAMMES_COUNT,
  otherProgrammeEditions,
  type SidebarEditionFields,
} from '@/lib/award-category'
import { EDITION_STATUS_COPY_KEYS, type EditionStatusCopyKey } from '@/lib/awards-programme-copy'
import { editionStatus, editionStatusLabelKey } from '@/lib/awards-status'
import { countryName } from '@/lib/countries'
import { formatDateRange, formatLongDate } from '@/lib/dates'
import { RELATED_EVENTS_COUNT, relatedEventItems } from '@/lib/event-page'
import { countOr, picksThenFill, present, topStoriesSplit } from '@/lib/picks'
import { RELATED_RESEARCH_COUNT, relatedResearchItems } from '@/lib/research-report'

import {
  ANY_EDITORIAL_POST_PICK,
  BRAND_ITEM_PICK,
  BRAND_POST_PICK,
  EXPLORE_POSTS_FILL,
  OTHER_AWARDS_EDITION,
  OTHER_AWARDS_FILL,
  OPEN_AWARDS_FILL,
  POST_BRIEFS_FILL,
  POST_LIST_FILL,
  RECORD_FILL_BRANCHES,
  RELATED_EVENT,
  RELATED_EVENTS_FILL,
  RELATED_RESEARCH,
  RELATED_RESEARCH_FILL,
  TOP_PICKS_FILL_OLDER,
  TOP_PICKS_FILL_RECENT,
  TOP_STORIES_FILL,
  WEEKLY_ROUNDUP_FILL,
} from './fragments'
// Leaf module only (no schema type file, no component): importing a schema file here closes an import cycle
// schema → input → auto-fill → schema, which crashed Studio at load.
import {
  EXPLORE_CARD_ITEM_MAX,
  EXPLORE_CARD_SOURCES,
  HIGHLIGHTS_SOURCES,
  highlightsCount,
  highlightsSourceOf,
  POST_BRIEFS_MAX,
  POST_CARDS_COUNT,
  TOP_PICKS_POST_COUNT,
  TOP_STORIES_ARTICLE_COUNT,
  topStoriesSlideCount,
  WEEKLY_ROUNDUP_POST_COUNT,
} from './schema/blocks/shared'

/** One item as the panel lists it: posts and shared records (awards, events, research). */
export type AutoFillItem = {
  _id: string
  _type: string
  title: string | null
  publishedAt?: string | null
  startDate?: string | null
  endDate?: string | null
  /** "Hide the date and time on the page" on an event or awards edition: the panel leaves the date out too. */
  hideDateTime?: boolean | null
  image?: string | null
  sponsored?: boolean | null
  /** A line under the title in place of the date, when the list has more to say (awards sidebar: status, country, dates). */
  subtitle?: string | null
}

type Ref = { _id: string; _type?: string; sponsored?: boolean | null }

export type AutoFillResult = { picks: (Ref | null)[] | null; slides?: (Ref | null)[] | null; articles?: (Ref | null)[] | null; fill: (AutoFillItem | null)[] | null }

type Block = Record<string, unknown> & { _type?: string; count?: unknown; source?: unknown }

export type AutoFillSpec = {
  /** GROQ run with `$block`, `$brand`, `$today` and `params`. */
  query: string
  /** Extra query parameters. */
  params?: Record<string, unknown>
  /** The fill items the site shows now, in site order. `today` is the UK date the query ran with. */
  select: (result: AutoFillResult, block: Block, brand: string, today: string) => AutoFillItem[]
  /** The most picks the field allows (Studio validation), so pinning never exceeds it. */
  max: (block: Block, brand: string) => number
  /** A fixed brand, for a document without a `brand` field (a singleton of one brand). */
  brand?: string
  /**
   * How a pin is stored when the picks are objects holding the reference (`{ _type: type, [field]: reference }`);
   * plain references otherwise.
   */
  pin?: { type: string; field: string }
  /** The panel's explanation line, when the default (posts) one does not fit. */
  hint?: string
}

// The fields the panel lists. Posts carry the image; shared records come in the HIGHLIGHT_ITEM shape of the fill.
const POST_ITEM = /* groq */ `_id, _type, title, publishedAt, "image": image.asset._ref, "sponsored": defined(sponsor)`
const PICK = /* groq */ `_id, _type, "sponsored": defined(sponsor)`

// `pick` is the site's pick filter for the field (brand rule), so a pick the site drops frees its place here too.
const picksQuery = (field: string, fill: string, pick: string = BRAND_POST_PICK) => /* groq */ `$block{
  "picks": ${field}${pick}->{ ${PICK} },
  "fill": ${fill}
}`

/** The fill places of a picks-then-fill block: what follows the picks in the merged list. */
const fillPart = (picks: (Ref | null)[] | null | undefined, fill: (AutoFillItem | null)[] | null | undefined, count: number) => {
  const merged = picksThenFill<Ref | AutoFillItem>(picks, fill, count)
  const picked = new Set(present(picks).map((pick) => pick._id))

  return merged.filter((item): item is AutoFillItem => !picked.has(item._id))
}

const ofType = <T extends { _type?: string }>(items: (T | null)[] | null | undefined, type: string | undefined) =>
  (items ?? []).filter((item): item is T => item !== null && item._type === type)

const recordType = (source: unknown) => highlightsSourceOf(source)?.type

type SidebarEdition = SidebarEditionFields & {
  endDate: string | null
  hideDateTime: boolean | null
  country: string | null
  publicAnnouncement: boolean | null
}
type OtherProgrammesResult = {
  picks: { title: string | null; edition: SidebarEdition | null }[] | null
  fill: SidebarEdition[] | null
  statuses: Partial<Record<EditionStatusCopyKey, string | null>> | null
}

/**
 * The awards pages' sidebar fill matches no page programme here (the Studio has no awards page): GROQ compares it
 * with each programme's slug, and a slug never holds a NUL character.
 */
const NO_PROGRAMME = '\u0000'

/**
 * The "Other awards programmes" sidebar of an awards page document (award category page, awards programme page). The
 * status labels come from the published awards programme page document, the one source for both pages.
 */
const otherProgrammesSpec = (hint: string): AutoFillSpec => ({
  query: /* groq */ `$block{
    "picks": otherProgrammes[]{ title, "edition": edition->{ ${OTHER_AWARDS_EDITION} } },
    "fill": ${OTHER_AWARDS_FILL},
    "statuses": *[_id == $statusesId][0]{ ${EDITION_STATUS_COPY_KEYS.join(', ')} }
  }`,
  params: { programme: NO_PROGRAMME, statusesId: AWARDS_PROGRAMME_PAGE_ID },
  brand: 'clearview',
  pin: { type: 'otherProgrammePick', field: 'edition' },
  hint,
  select: (result, _block, _brand, today) => {
    const { picks, fill, statuses } = result as unknown as OtherProgrammesResult

    return otherProgrammeEditions(picks, fill ?? [], { today, excludeProgramme: null })
      .filter((item) => !item.picked)
      .map(({ edition, title }) => {
        // The fill holds upcoming editions only, so winners never decide the status here.
        const status = editionStatus({ ...edition, hasWinners: false }, today)
        const label = status ? statuses?.[editionStatusLabelKey(status, edition.publicAnnouncement)] : null

        return {
          _id: edition._id,
          _type: 'awardsProgramme',
          title,
          startDate: edition.startDate,
          endDate: edition.endDate,
          subtitle: [
            label || null,
            countryName(edition.country),
            edition.hideDateTime ? null : formatDateRange(edition.startDate, edition.endDate),
          ]
            .filter(Boolean)
            .join(' · '),
        }
      })
  },
  max: () => OTHER_PROGRAMMES_COUNT,
})

/**
 * The awards programme page's "Open awards programmes" list. The Studio has no edition page, so no edition is left out:
 * GROQ compares `$editionId` with each edition's id, and an id never holds a NUL character.
 */
const NO_EDITION = '\u0000'

const openProgrammesSpec: AutoFillSpec = {
  query: /* groq */ `$block{
    "picks": otherProgrammes[]{ title, "edition": edition->{ ${OTHER_AWARDS_EDITION} } },
    "fill": ${OPEN_AWARDS_FILL},
    "statuses": *[_id == $statusesId][0]{ ${EDITION_STATUS_COPY_KEYS.join(', ')} }
  }`,
  params: { editionId: NO_EDITION, statusesId: AWARDS_PROGRAMME_PAGE_ID },
  brand: 'clearview',
  pin: { type: 'otherProgrammePick', field: 'edition' },
  hint: "Listed on the site after the picks: every edition whose nominations are open, closing soonest first, from every publication. Published editions only. A pick past its deadline is hidden. On an edition's own page, that edition is skipped.",
  select: (result, _block, _brand, today) => {
    const { picks, fill, statuses } = result as unknown as OtherProgrammesResult

    return openProgrammeEditions(picks, fill ?? [], { today, excludeEdition: null })
      .filter((item) => !item.picked)
      .map(({ edition, title }) => {
        const status = editionStatus({ ...edition, hasWinners: false }, today)
        const label = status ? statuses?.[editionStatusLabelKey(status, edition.publicAnnouncement)] : null

        return {
          _id: edition._id,
          _type: 'awardsProgramme',
          title,
          startDate: edition.startDate,
          endDate: edition.endDate,
          subtitle: [label || null, formatLongDate(edition.nominationsClosingDate)].filter(Boolean).join(' · '),
        }
      })
  },
  max: () => OPEN_PROGRAMMES_PINS,
}

type RelatedEvent = {
  _id: string
  title: string | null
  startDate: string | null
  endDate: string | null
  hideDateTime: boolean | null
  venue: string | null
}
type RelatedEventsResult = { picks: { title: string | null; event: RelatedEvent | null }[] | null; fill: RelatedEvent[] | null }

/**
 * The event page's "Related events" sidebar. The Studio has no event page, so no event is left out: GROQ compares
 * `$eventId` with each event's id, and an id never holds a NUL character.
 */
const NO_EVENT = '\u0000'

const relatedEventsSpec: AutoFillSpec = {
  query: /* groq */ `$block{
    "picks": relatedEvents[]{ title, "event": event->{ ${RELATED_EVENT} } },
    "fill": ${RELATED_EVENTS_FILL}
  }`,
  params: { eventId: NO_EVENT },
  brand: 'clearview',
  pin: { type: 'relatedEventPick', field: 'event' },
  hint: "Fills the empty places on the site. Published events only. On an event's own page, that event is replaced by the next one.",
  select: (result) => {
    const { picks, fill } = result as unknown as RelatedEventsResult

    return relatedEventItems(picks, fill ?? [], { excludeId: null })
      .filter((item) => !item.picked)
      .map(({ event, title }) => ({
        _id: event._id,
        _type: 'conferenceEvent',
        title,
        startDate: event.startDate,
        endDate: event.endDate,
        subtitle: [event.hideDateTime ? null : formatDateRange(event.startDate, event.endDate), event.venue]
          .filter(Boolean)
          .join(' · '),
      }))
  },
  max: () => RELATED_EVENTS_COUNT,
}

type RelatedReport = {
  _id: string
  title: string | null
  publishedAt: string | null
  downloadThumbnail: { asset?: { _ref?: string } | null } | null
}
type RelatedResearchResult = { picks: (RelatedReport | null)[] | null; fill: RelatedReport[] | null }

/**
 * A resource's own "Related research" list (research report page). The field sits on the resource, so `$block` is the
 * whole document and its id is the report the site leaves out of its own list.
 */
const relatedResearchSpec: AutoFillSpec = {
  query: /* groq */ `$block{
    "picks": relatedResearch[]->{ ${RELATED_RESEARCH} },
    "fill": ${RELATED_RESEARCH_FILL}
  }`,
  brand: 'clearview',
  hint: 'Fills the empty places on the site with the latest research reports. Published reports only. This report never appears in its own list.',
  select: (result, block) => {
    const { picks, fill } = result as unknown as RelatedResearchResult
    const excludeId = typeof block._id === 'string' ? block._id : null

    return relatedResearchItems(picks, fill ?? [], { excludeId })
      .filter((item) => !item.picked)
      .map(({ report }) => ({
        _id: report._id,
        _type: 'resource',
        title: report.title,
        publishedAt: report.publishedAt,
        image: report.downloadThumbnail?.asset?._ref ?? null,
      }))
  },
  max: () => RELATED_RESEARCH_COUNT,
}

const SPECS: Record<string, AutoFillSpec> = {
  'topStories.slides': {
    query: /* groq */ `$block{
      "slides": slides${ANY_EDITORIAL_POST_PICK}->{ ${PICK} },
      "articles": articles${ANY_EDITORIAL_POST_PICK}->{ ${PICK} },
      "fill": ${TOP_STORIES_FILL}{ ${POST_ITEM} }
    }`,
    select: (result, _block, brand) =>
      topStoriesSplit(result.slides, result.articles, result.fill, topStoriesSlideCount(brand), TOP_STORIES_ARTICLE_COUNT)
        .fillSlides as AutoFillItem[],
    max: (_block, brand) => topStoriesSlideCount(brand),
  },
  'topStories.articles': {
    query: /* groq */ `$block{
      "slides": slides${ANY_EDITORIAL_POST_PICK}->{ ${PICK} },
      "articles": articles${ANY_EDITORIAL_POST_PICK}->{ ${PICK} },
      "fill": ${TOP_STORIES_FILL}{ ${POST_ITEM} }
    }`,
    select: (result, _block, brand) =>
      topStoriesSplit(result.slides, result.articles, result.fill, topStoriesSlideCount(brand), TOP_STORIES_ARTICLE_COUNT)
        .fillArticles as AutoFillItem[],
    max: () => TOP_STORIES_ARTICLE_COUNT,
  },
  'postCards.posts': {
    query: picksQuery('posts', `${POST_LIST_FILL}{ ${POST_ITEM} }`),
    select: (result) => fillPart(result.picks, result.fill, POST_CARDS_COUNT),
    max: () => POST_CARDS_COUNT,
  },
  'postBriefs.posts': {
    query: picksQuery('posts', `${POST_BRIEFS_FILL}{ ${POST_ITEM} }`),
    select: (result, block) => fillPart(result.picks, result.fill, countOr(block.count, POST_BRIEFS_MAX, POST_BRIEFS_MAX)),
    max: (block) => countOr(block.count, POST_BRIEFS_MAX, POST_BRIEFS_MAX),
  },
  'weeklyRoundup.posts': {
    query: picksQuery('posts', `${WEEKLY_ROUNDUP_FILL}{ ${POST_ITEM} }`),
    select: (result) => fillPart(result.picks, result.fill, WEEKLY_ROUNDUP_POST_COUNT),
    max: () => WEEKLY_ROUNDUP_POST_COUNT,
  },
  'topPicks.posts': {
    query: picksQuery(
      'posts',
      `[...${TOP_PICKS_FILL_RECENT}{ ${POST_ITEM} }, ...${TOP_PICKS_FILL_OLDER}{ ${POST_ITEM} }]`,
    ),
    // A pick that got a sponsor after picking is dropped on the site, so it frees a place.
    select: (result) =>
      fillPart(
        (result.picks ?? []).filter((pick) => pick !== null && !pick.sponsored),
        result.fill,
        TOP_PICKS_POST_COUNT,
      ),
    max: () => TOP_PICKS_POST_COUNT,
  },
  'highlights.items': {
    query: picksQuery('items', `select(${RECORD_FILL_BRANCHES})`, '[]'),
    select: (result, block) => {
      const source = highlightsSourceOf(block.source)

      if (!source) {
        return []
      }

      return fillPart(
        ofType(result.picks, source.type),
        ofType(result.fill, source.type),
        highlightsCount(source.value, block.count),
      )
    },
    max: (block) => {
      const source = highlightsSourceOf(block.source)

      return source ? highlightsCount(source.value, block.count) : 0
    },
  },
  'exploreCard.items': {
    query: picksQuery(
      'items',
      `select(source == "posts" => ${EXPLORE_POSTS_FILL}{ ${POST_ITEM} }, ${RECORD_FILL_BRANCHES})`,
      BRAND_ITEM_PICK,
    ),
    select: (result, block) => {
      const type = EXPLORE_CARD_SOURCES.find((source) => source.value === block.source)?.type ?? recordType(block.source)

      if (!type) {
        return []
      }

      return fillPart(
        ofType(result.picks, type),
        ofType(result.fill, type),
        countOr(block.count, EXPLORE_CARD_ITEM_MAX, EXPLORE_CARD_ITEM_MAX),
      )
    },
    max: (block) => countOr(block.count, EXPLORE_CARD_ITEM_MAX, EXPLORE_CARD_ITEM_MAX),
  },
  'awardCategoryPage.otherProgrammes': otherProgrammesSpec(
    "Fills the empty places on the site. Published editions only. On a programme's own category pages, its edition is replaced by the next one.",
  ),
  'eventPage.relatedEvents': relatedEventsSpec,
  'resource.relatedResearch': relatedResearchSpec,
  'awardsProgrammePage.otherProgrammes': openProgrammesSpec,
}

/** The spec for a picks field (`blockType.fieldName`), or null when the field has no automatic fill. */
export function autoFillSpec(blockType: unknown, field: string): AutoFillSpec | null {
  return typeof blockType === 'string' ? (SPECS[`${blockType}.${field}`] ?? null) : null
}

/** Shared record types the highlights and Explore fills return; exported for the panel's date line. */
export const RECORD_TYPES: string[] = HIGHLIGHTS_SOURCES.map((source) => source.type)
