import { ThListIcon } from '@sanity/icons/ThList'
import { defineField, defineType } from 'sanity'

import {
  RECORD_LISTING_TEMPLATES,
  RECORD_LISTING_TYPE_TOKEN,
  templateError,
  type RecordListingCopyKey,
  type RecordListingTemplateKey,
} from '@/lib/record-listing-copy'
import { SHARED_LISTINGS_PAGE_DOCUMENT_ID } from '@/lib/shared-listings'

import { adminLabelField } from '../fields'

/*
 * The awards, events and research lists of the shared listings page (ClearView): tabs, Region / Year / Status filters,
 * the records and the pagination. The records come from the awards editions, conference events and research reports
 * themselves; the route picks the tab from its path. This block holds every visible label. The awards status labels
 * are the awards programme page's (its Statuses tab), the one source for every awards page.
 * The design texts are the fields' initial values only: the page renders what is stored.
 */

const label = (
  name: RecordListingCopyKey,
  title: string,
  fieldset: string,
  initialValue: string,
  description?: string,
) =>
  defineField({
    name,
    title,
    type: 'string',
    description,
    fieldset,
    initialValue,
    validation: (Rule) => Rule.required(),
  })

// A label with placeholders (RECORD_LISTING_TEMPLATES), each used exactly once.
const template = (
  name: RecordListingTemplateKey,
  title: string,
  fieldset: string,
  initialValue: string,
  description = `Placeholders: ${RECORD_LISTING_TEMPLATES[name].join(', ')}.`,
) =>
  defineField({
    name,
    title,
    type: 'string',
    description,
    fieldset,
    initialValue,
    validation: (Rule) => Rule.required().custom((value: string | undefined) => templateError(name, value) ?? true),
  })

const onSharedListingsPage = (document: unknown) =>
  String((document as { _id?: string } | undefined)?._id ?? '').replace(/^drafts\./, '') === SHARED_LISTINGS_PAGE_DOCUMENT_ID

export const recordListing = defineType({
  name: 'recordListing',
  title: 'Awards, events and research list',
  type: 'object',
  icon: ThListIcon,
  // Only the shared listings page's routes give the block its records and tab: anywhere else it would render nothing.
  validation: (Rule) =>
    Rule.custom((_value, context) =>
      onSharedListingsPage(context.document) ? true : 'This block works on the shared listings page only',
    ),
  fieldsets: [
    // Tab paths: Awards /events-category/awards; Events /events-category/summits, /briefings and /webinar together;
    // Research /resource-categories/research.
    { name: 'tabs', title: 'Tabs', options: { columns: 3 } },
    { name: 'filters', title: 'Filters', options: { collapsible: true, collapsed: true, columns: 2 } },
    {
      name: 'statuses',
      title: 'Event statuses',
      options: { collapsible: true, collapsed: true, columns: 3 },
    },
    { name: 'cards', title: 'Cards', options: { collapsible: true, collapsed: true, columns: 3 } },
    { name: 'results', title: 'Results count', options: { collapsible: true, collapsed: true, columns: 2 } },
    {
      name: 'nouns',
      title: 'Record nouns',
      description: `Replace ${RECORD_LISTING_TYPE_TOKEN} in the results count and the empty state text.`,
      options: { collapsible: true, collapsed: true, columns: 3 },
    },
    { name: 'empty', title: 'Empty state', options: { collapsible: true, collapsed: true, columns: 3 } },
    { name: 'pagination', title: 'Pagination', options: { collapsible: true, collapsed: true, columns: 2 } },
  ],
  fields: [
    adminLabelField,
    label('awardsTabLabel', 'Awards', 'tabs', 'Awards'),
    label('eventsTabLabel', 'Events', 'tabs', 'Forums & Summits'),
    label('researchTabLabel', 'Research', 'tabs', 'Research'),

    label('regionFilterLabel', 'Region', 'filters', 'Region', 'Options: the Event regions that have records.'),
    label('yearFilterLabel', 'Year', 'filters', 'Year'),
    label('statusFilterLabel', 'Status', 'filters', 'Status', 'Awards options come from Awards page texts.'),
    label('allRegionsLabel', 'All regions option', 'filters', 'All regions'),
    label('allYearsLabel', 'All years option', 'filters', 'All years'),
    label('allStatusesLabel', 'All statuses option', 'filters', 'All statuses'),

    // Upcoming: the event's last day is today or later. Each label also names its status filter option.
    label('upcomingEventLabel', 'Upcoming event', 'statuses', 'Upcoming'),
    label('pastEventLabel', 'Past event', 'statuses', 'Past'),
    // Unused since research cards (v1.2) have no status tag and the Research tab no Status filter. Remove with the
    // `published` listing status (src/lib/shared-listings.ts) in a later cleanup.
    defineField({ name: 'publishedLabel', title: 'Published research', type: 'string', fieldset: 'statuses', hidden: true }),

    label('locationFallbackLabel', 'No venue', 'cards', 'Location to be confirmed'),
    label('dateFallbackLabel', 'No date', 'cards', 'Date to be confirmed'),
    template('opensLabel', 'Nominations opening', 'cards', 'Opens {date}', 'Awards launching soon; {date} is the opening date.'),
    label('researchTypeLabel', 'Research type', 'cards', 'Research', 'Before the date on research cards.'),

    template('resultsCountText', 'One page', 'results', '{count} {type}'),
    template('resultsRangeText', 'Several pages', 'results', '{from}–{to} of {count} {type}'),

    label('emptyAwardNoun', 'Awards', 'nouns', 'awards programme'),
    label('emptyEventNoun', 'Events', 'nouns', 'event'),
    label('emptyResearchNoun', 'Research', 'nouns', 'report'),
    label('awardPluralNoun', 'Awards, plural', 'nouns', 'awards programmes'),
    label('eventPluralNoun', 'Events, plural', 'nouns', 'events'),
    label('researchPluralNoun', 'Research, plural', 'nouns', 'reports'),

    label('emptyAwardsHeading', 'Awards heading', 'empty', 'No awards programmes match'),
    label('emptyEventsHeading', 'Events heading', 'empty', 'No forums or summits match'),
    label('emptyResearchHeading', 'Research heading', 'empty', 'No reports match'),
    template('emptyText', 'Text', 'empty', `Try a different filter, or clear the filters to see every ${RECORD_LISTING_TYPE_TOKEN}.`),
    label('emptyButtonLabel', 'Button', 'empty', 'Clear filters'),

    label('previousLabel', 'Previous page', 'pagination', 'Previous'),
    label('nextLabel', 'Next page', 'pagination', 'Next'),
  ],
  preview: {
    select: { adminLabel: 'adminLabel' },
    prepare({ adminLabel }) {
      return { title: adminLabel || 'Awards, events and research list', subtitle: 'Record listing', media: ThListIcon }
    },
  },
})
