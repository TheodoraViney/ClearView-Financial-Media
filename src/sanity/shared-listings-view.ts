import { stegaClean, type StegaBranded } from 'next-sanity'

import { brandPath } from '@/brands'
import type { BlockOf } from '@/components/blocks/types'
import type { EditionStatusCopy } from '@/lib/awards-programme-copy'
import { EDITION_STATUS_LABELS, editionStatus } from '@/lib/awards-status'
import { pageWindow } from '@/lib/categories'
import { formatDateRange, formatLongDate } from '@/lib/dates'
import { countryName } from '@/lib/countries'
import { isUpcomingEvent } from '@/lib/event-page'
import { sharedRecordHref } from '@/lib/links'
import {
  fillTemplate,
  RECORD_LISTING_COPY_KEYS,
  RECORD_LISTING_COUNT_TOKEN,
  RECORD_LISTING_DATE_TOKEN,
  RECORD_LISTING_FROM_TOKEN,
  RECORD_LISTING_TO_TOKEN,
  RECORD_LISTING_TYPE_TOKEN,
  type RecordListingCopy,
  type RecordListingCopyKey,
} from '@/lib/record-listing-copy'
import { regionResolver } from '@/lib/regions'
import {
  editionGroup,
  filterListing,
  LISTING_PAGE_SIZE,
  listingHref,
  listingOptions,
  listingPageCount,
  parseListingFilters,
  parseListingPage,
  rankListing,
  SHARED_LISTINGS_TAB_PATHS,
  SHARED_LISTINGS_TABS,
  STATUS_PARAMS,
  type ListingFilters,
  type ListingFilterView,
  type ListingImageKind,
  type ListingRecord,
  type ListingRowView,
  type ListingState,
  type ListingStatus,
  type ListingStatusVariant,
  type RawSearchParams,
  type RecordListingView,
  type SharedListingsTab,
  type StatusParam,
} from '@/lib/shared-listings'

import { toStatuses } from './award-category-view'
import { toImage } from './image'
import type { SHARED_LISTINGS_PAGE_QUERY_RESULT } from './types'

type QueryData = StegaBranded<SHARED_LISTINGS_PAGE_QUERY_RESULT>

/** The query result with what the page needs to render: the page document and the awards status labels. */
export type SharedListingsData = QueryData & {
  page: NonNullable<QueryData['page']>
  statuses: NonNullable<QueryData['statuses']>
}

/** Whether the page can render: the shared listings page document and the awards programme page's status labels. */
export const isCompletePage = (data: QueryData): data is SharedListingsData => Boolean(data.page && data.statuses)

/**
 * What the shared listings route hands its record listing block: the tab and path the route opens, the URL, the UK
 * date the statuses are derived with, and the open tab's records. A record listing block without it renders nothing.
 */
export type RecordListingContext = {
  tab: SharedListingsTab
  /** The route's own path: the filter form's action, Clear filters and the pagination links. */
  path: string
  params: RawSearchParams
  today: string
  data: SharedListingsData
}

type RecordListingBlock = BlockOf<'recordListing'>

/** The labels as the CMS holds them, stega kept for click-to-edit. Every label is required in the Studio. */
function toCopy(block: RecordListingBlock): RecordListingCopy {
  return Object.fromEntries(RECORD_LISTING_COPY_KEYS.map((key) => [key, block[key] ?? ''])) as RecordListingCopy
}

const TAB_LABELS = {
  awards: 'awardsTabLabel',
  events: 'eventsTabLabel',
  research: 'researchTabLabel',
} as const satisfies Record<SharedListingsTab, RecordListingCopyKey>

/** Each tab's record noun, singular and plural: the results summary and the empty state text. */
const NOUNS = {
  awards: { one: 'emptyAwardNoun', other: 'awardPluralNoun' },
  events: { one: 'emptyEventNoun', other: 'eventPluralNoun' },
  research: { one: 'emptyResearchNoun', other: 'researchPluralNoun' },
} as const satisfies Record<SharedListingsTab, { one: RecordListingCopyKey; other: RecordListingCopyKey }>

const EMPTY_HEADINGS = {
  awards: 'emptyAwardsHeading',
  events: 'emptyEventsHeading',
  research: 'emptyResearchHeading',
} as const satisfies Record<SharedListingsTab, RecordListingCopyKey>

/** The status tag's look of every status (listing-card v1.2). */
const STATUS_VARIANTS: Record<ListingStatus, ListingStatusVariant> = {
  submissionsOpen: 'open',
  launchingSoon: 'upcoming',
  ceremonyDue: 'neutral',
  winnersAnnounced: 'closed',
  upcoming: 'open',
  past: 'closed',
}

/** The row and filter label of every status: awards from the awards programme page, the rest from the block. */
function statusLabels(copy: RecordListingCopy, statuses: EditionStatusCopy): Record<ListingStatus, string> {
  return {
    launchingSoon: statuses[EDITION_STATUS_LABELS.launchingSoon],
    submissionsOpen: statuses[EDITION_STATUS_LABELS.submissionsOpen],
    ceremonyDue: statuses[EDITION_STATUS_LABELS.ceremonyDue],
    winnersAnnounced: statuses[EDITION_STATUS_LABELS.winnersAnnounced],
    upcoming: copy.upcomingEventLabel,
    past: copy.pastEventLabel,
  }
}

const IMAGE_KINDS: Record<SharedListingsTab, ListingImageKind> = { awards: 'wordmark', events: 'wordmark', research: 'cover' }

// The status each URL value selects, for the option labels: STATUS_PARAMS of every tab in one table.
const STATUS_OF_PARAM = Object.assign({}, ...Object.values(STATUS_PARAMS)) as Record<StatusParam, ListingStatus>

/** How a record's row reads its labels and the block's copy. */
type RowLabels = { statuses: Record<ListingStatus, string>; copy: RecordListingCopy }

/** A record's row, built once the labels are known. The ranking, filters and page count need no labels. */
type RowOf = (labels: RowLabels) => ListingRowView

/**
 * The card's location: the venue name, then the country unless the name already carries it ("The Westin Singapore");
 * the country alone without a venue; null without either. The venue address stays on the record page. Stega kept on
 * the venue name for click-to-edit.
 */
function cardLocation(venue: string | null | undefined, countryCode: string | null | undefined): string | null {
  // "Hong Kong SAR China" reads as "Hong Kong" on a card, and venue names say "Hong Kong".
  const country = countryName(stegaClean(countryCode))?.replace(/ SAR China$/, '') ?? null
  const name = venue && stegaClean(venue).trim() ? venue.trim() : null

  if (!name) {
    return country
  }

  return country && !stegaClean(name).toLowerCase().includes(country.toLowerCase()) ? `${name}, ${country}` : name
}

/** The card's date line: the date range unless the record hides its dates, else the fallback label (null when empty). */
function cardDate(
  record: { hideDateTime?: boolean | null; startDate: string | null; endDate?: string | null },
  fallback: string,
): string | null {
  return (!stegaClean(record.hideDateTime) && formatDateRange(record.startDate, record.endDate ?? null)) || fallback || null
}

/** The card's status tag, its look from the status. */
const toStatus = (labels: RowLabels, status: ListingStatus | null, detail: string | null = null): ListingRowView['status'] =>
  status ? { label: labels.statuses[status], variant: STATUS_VARIANTS[status], detail } : null

/** The card link's accessible name: the visible lines in order, stega removed, comma-separated. */
const ariaLabel = (parts: (string | null | undefined)[]): string =>
  parts
    .map((part) => (part ? stegaClean(part).trim() : ''))
    .filter(Boolean)
    .join(', ')

/** A row from its visible parts, with the accessible name built from them. */
function toRow(row: Omit<ListingRowView, 'ariaLabel'>): ListingRowView {
  return {
    ...row,
    ariaLabel: ariaLabel([row.title, row.location, row.date, row.status?.label, row.status?.detail]),
  }
}

/** A record's link and how to build its row. */
type RecordItem = { href: string | null; row: RowOf }

/** The open tab's records and the event regions: all the page count needs (SHARED_LISTINGS_RECORDS_QUERY). */
export type SharedListingsRecords = Pick<QueryData, 'regions' | 'awards' | 'events' | 'research'>

/** The event regions, stega-free: slugs are compared, so only the titles keep stega (regionTitles). */
const cleanRegions = (data: SharedListingsRecords) =>
  data.regions.flatMap((region) => {
    const slug = stegaClean(region.slug)
    return slug ? [{ slug, title: stegaClean(region.title) ?? '' }] : []
  })

/** The title of each region by slug, stega kept for click-to-edit. */
const regionTitles = (data: SharedListingsData) =>
  new Map(data.regions.flatMap((region) => (region.slug ? [[stegaClean(region.slug), region.title ?? '']] : [])))

/** The tab's records as the ranking and filters see them, each carrying its link and how to build its row. */
function toRecords(tab: SharedListingsTab, data: SharedListingsRecords, today: string): ListingRecord<RecordItem>[] {
  const regionOf = regionResolver(cleanRegions(data))

  switch (tab) {
    case 'awards':
      return data.awards.map((edition) => {
        const startDate = stegaClean(edition.startDate)
        const href = sharedRecordHref('awardsProgramme', edition.slug, 'clearview')
        const closingDate = stegaClean(edition.nominationsClosingDate)
        const region = regionOf(stegaClean(edition.country), stegaClean(edition.programmeRegion))
        const status = editionStatus(
          {
            nominationsOpeningDate: stegaClean(edition.nominationsOpeningDate),
            nominationsClosingDate: closingDate,
            startDate,
            hasWinners: Boolean(edition.hasWinners),
          },
          today,
        )

        return {
          id: edition._id,
          title: stegaClean(edition.title) ?? '',
          date: startDate,
          region,
          status,
          group: editionGroup(status),
          rankDate:
            status === 'submissionsOpen'
              ? closingDate
              : status === 'launchingSoon'
                ? stegaClean(edition.nominationsOpeningDate)
                : startDate,
          item: {
            href,
            row: (labels) => {
              const opening = stegaClean(edition.nominationsOpeningDate)
              const opens = labels.copy.opensLabel
              const detail =
                status === 'launchingSoon' && opening && opens
                  ? fillTemplate(opens, { [RECORD_LISTING_DATE_TOKEN]: formatLongDate(opening) ?? '' })
                  : null

              return toRow({
                key: edition._id,
                title: edition.title ?? '',
                href,
                location: cardLocation(edition.venue, edition.country) ?? (labels.copy.locationFallbackLabel || null),
                date: cardDate({ ...edition, startDate, endDate: stegaClean(edition.endDate) }, labels.copy.dateFallbackLabel),
                dateTime: null,
                typeLabel: null,
                status: toStatus(labels, status, detail),
                image: toImage(edition.logo),
              })
            },
          },
        }
      })
    case 'events':
      return data.events.map((event) => {
        const startDate = stegaClean(event.startDate)
        const endDate = stegaClean(event.endDate)
        const href = sharedRecordHref('conferenceEvent', event.slug, 'clearview')
        // An event turns past the day after it ends (isUpcomingEvent with the UK `today`).
        const upcoming = isUpcomingEvent({ startDate, endDate }, today)
        const status = upcoming ? 'upcoming' : 'past'

        return {
          id: event._id,
          title: stegaClean(event.title) ?? '',
          date: startDate,
          // Events carry no region: it would come from the venue country, which many lack.
          region: null,
          status,
          group: status,
          rankDate: startDate,
          item: {
            href,
            row: (labels) =>
              toRow({
                key: event._id,
                title: event.title ?? '',
                href,
                location: cardLocation(event.venue, event.country) ?? (labels.copy.locationFallbackLabel || null),
                date: cardDate({ ...event, startDate, endDate }, labels.copy.dateFallbackLabel),
                dateTime: null,
                typeLabel: null,
                status: toStatus(labels, status),
                image: toImage(event.logo),
              }),
          },
        }
      })
    case 'research':
      return data.research.map((report) => {
        const publishedAt = stegaClean(report.publishedAt)
        const href = sharedRecordHref('resource', report.slug, 'clearview')

        return {
          id: report._id,
          title: stegaClean(report.title) ?? '',
          date: publishedAt,
          region: null,
          status: null,
          group: 'past',
          rankDate: publishedAt,
          item: {
            href,
            row: (labels) =>
              toRow({
                key: report._id,
                title: report.title ?? '',
                href,
                location: null,
                date: formatLongDate(publishedAt),
                dateTime: publishedAt,
                // related-research-card: the type label and the date, no status tag. Unset until the block holds it.
                typeLabel: labels.copy.researchTypeLabel || null,
                status: null,
                image: toImage(report.cover),
              }),
          },
        }
      })
  }
}

/** The three filters of the GET form, those the tab has options for. */
function toFilterFields(
  tab: SharedListingsTab,
  ranked: ListingRecord<RecordItem>[],
  copy: RecordListingCopy,
  regions: Map<string, string>,
  labels: Record<ListingStatus, string>,
  options: ReturnType<typeof listingOptions>,
  filters: ListingFilters,
): ListingFilterView[] {
  // An option is disabled when, chosen together with the other filters, it would list nothing. The chosen option stays
  // enabled, so a combination reached by URL can still be seen and changed.
  const option = (name: keyof ListingFilters, value: string, label: string) => ({
    value,
    label,
    disabled: filters[name] !== value && filterListing(tab, ranked, { ...filters, [name]: value }).length === 0,
  })
  const fields: ListingFilterView[] = [
    {
      name: 'region',
      label: copy.regionFilterLabel,
      allLabel: copy.allRegionsLabel || copy.regionFilterLabel,
      options: options.regions.map((region) => option('region', region, regions.get(region) ?? region)),
      selected: filters.region,
    },
    {
      name: 'year',
      label: copy.yearFilterLabel,
      allLabel: copy.allYearsLabel || copy.yearFilterLabel,
      options: options.years.map((year) => option('year', year, year)),
      selected: filters.year,
    },
    {
      name: 'status',
      label: copy.statusFilterLabel,
      allLabel: copy.allStatusesLabel || copy.statusFilterLabel,
      options: options.statuses.map((status) => option('status', status, labels[STATUS_OF_PARAM[status]])),
      selected: filters.status,
    },
  ]

  return fields.filter((field) => field.options.length > 0)
}

/** The ranked records matching the URL's filters, the tab's filter options and the URL state. */
type ListingStateInput = Pick<RecordListingContext, 'tab' | 'params' | 'today'> & { data: SharedListingsRecords }

function listingState({ tab, params, today, data }: ListingStateInput) {
  const ranked = rankListing(toRecords(tab, data, today))
  const options = listingOptions(tab, ranked, cleanRegions(data).map((region) => region.slug))
  const filters = parseListingFilters(params, options)
  const records = filterListing(tab, ranked, filters)

  return { ranked, records, options, state: { ...filters, page: parseListingPage(params) } satisfies ListingState }
}

/**
 * Whether the URL asks for a page past the end of the open tab's list. The proxy answers those with a 404 before
 * rendering (src/sanity/listing-page-check.ts): the route's own 404 would stream after the layout, as a 200.
 */
export function isPastListingEnd(input: ListingStateInput): boolean {
  const { records, state } = listingState(input)

  return state.page > listingPageCount(records.length)
}

/**
 * The URL state the route's metadata needs (a filtered or paged view is noindex), or null for a page past the end,
 * which the record listing block answers with a 404.
 */
export function sharedListingsState(context: Omit<RecordListingContext, 'path'>): ListingState | null {
  const { records, state } = listingState(context)

  return state.page <= listingPageCount(records.length) ? state : null
}

/** The links of the records the open page lists, in order: the listing's structured data. */
export function sharedListingsPageHrefs(context: Omit<RecordListingContext, 'path'>): string[] {
  const { records, state } = listingState(context)
  const start = (state.page - 1) * LISTING_PAGE_SIZE

  return records.slice(start, start + LISTING_PAGE_SIZE).flatMap((record) => record.item.href ?? [])
}

/**
 * The record listing block as plain props, or null for a page past the end (a 404). Twelve records a page; the
 * pagination links keep the filters, and a filter change (the GET form) drops the page number.
 */
export function toRecordListingView(block: RecordListingBlock, context: RecordListingContext): RecordListingView | null {
  const { tab, path, data } = context
  const { ranked, records, options, state } = listingState(context)
  const pages = listingPageCount(records.length)

  if (state.page > pages) {
    return null
  }

  const copy = toCopy(block)
  const statuses = statusLabels(copy, toStatuses(data.statuses))
  const regions = regionTitles(data)
  const labels: RowLabels = { statuses, copy }
  const start = (state.page - 1) * LISTING_PAGE_SIZE
  const rows = records.slice(start, start + LISTING_PAGE_SIZE).map((record) => record.item.row(labels))
  const total = records.length
  const nouns = NOUNS[tab]
  const href = (page: number) => listingHref(path, { ...state, page })

  return {
    tabs: SHARED_LISTINGS_TABS.map((key) => ({
      key,
      label: copy[TAB_LABELS[key]],
      href: brandPath('clearview', SHARED_LISTINGS_TAB_PATHS[key]),
      current: key === tab,
    })),
    filters: {
      action: brandPath('clearview', path),
      fields: toFilterFields(tab, ranked, copy, regions, statuses, options, state),
    },
    rows,
    imageKind: IMAGE_KINDS[tab],
    summary:
      total === 0
        ? ''
        : fillTemplate(pages > 1 ? copy.resultsRangeText : copy.resultsCountText, {
            [RECORD_LISTING_FROM_TOKEN]: start + 1,
            [RECORD_LISTING_TO_TOKEN]: start + rows.length,
            [RECORD_LISTING_COUNT_TOKEN]: total,
            [RECORD_LISTING_TYPE_TOKEN]: copy[total === 1 ? nouns.one : nouns.other],
          }),
    total,
    empty:
      rows.length === 0
        ? {
            heading: copy[EMPTY_HEADINGS[tab]],
            text: fillTemplate(copy.emptyText, { [RECORD_LISTING_TYPE_TOKEN]: copy[nouns.one] }),
            button: { label: copy.emptyButtonLabel, href: path },
          }
        : null,
    pagination: {
      pages: pageWindow(state.page, pages).map((page) =>
        page ? { page, href: href(page), current: page === state.page } : null,
      ),
      previousHref: state.page > 1 ? href(state.page - 1) : null,
      nextHref: state.page < pages ? href(state.page + 1) : null,
      previousLabel: copy.previousLabel,
      nextLabel: copy.nextLabel,
    },
  }
}
