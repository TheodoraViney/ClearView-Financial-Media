/*
 * Visible labels of the record listing block (`recordListing`: the awards, events and research lists of the shared
 * listings page), edited on the block in the Studio. The design texts live only as the fields' initial values in the
 * schema; the page renders the stored values. The awards status labels are not here: they are the awards programme
 * page's (src/lib/awards-status.ts).
 * Pure: no Sanity or Next imports, so the Studio validation and the page share the template rules.
 */

export const RECORD_LISTING_COPY_KEYS = [
  'awardsTabLabel',
  'eventsTabLabel',
  'researchTabLabel',
  'regionFilterLabel',
  'yearFilterLabel',
  'statusFilterLabel',
  'allRegionsLabel',
  'allYearsLabel',
  'allStatusesLabel',
  'upcomingEventLabel',
  'pastEventLabel',
  'publishedLabel',
  'locationFallbackLabel',
  'dateFallbackLabel',
  'opensLabel',
  'researchTypeLabel',
  'resultsCountText',
  'resultsRangeText',
  'emptyAwardNoun',
  'emptyEventNoun',
  'emptyResearchNoun',
  'awardPluralNoun',
  'eventPluralNoun',
  'researchPluralNoun',
  'emptyAwardsHeading',
  'emptyEventsHeading',
  'emptyResearchHeading',
  'emptyText',
  'emptyButtonLabel',
  'previousLabel',
  'nextLabel',
] as const

export type RecordListingCopyKey = (typeof RECORD_LISTING_COPY_KEYS)[number]

export type RecordListingCopy = Record<RecordListingCopyKey, string>

/** Replaced by the open tab's noun: singular in the empty state text, singular or plural in the results summary. */
export const RECORD_LISTING_TYPE_TOKEN = '{type}'
export const RECORD_LISTING_COUNT_TOKEN = '{count}'
export const RECORD_LISTING_FROM_TOKEN = '{from}'
export const RECORD_LISTING_TO_TOKEN = '{to}'
/** Replaced in the "Opens" label by the nominations opening date. */
export const RECORD_LISTING_DATE_TOKEN = '{date}'

/** The placeholders each template takes, each exactly once. */
export const RECORD_LISTING_TEMPLATES = {
  emptyText: [RECORD_LISTING_TYPE_TOKEN],
  resultsCountText: [RECORD_LISTING_COUNT_TOKEN, RECORD_LISTING_TYPE_TOKEN],
  resultsRangeText: [RECORD_LISTING_FROM_TOKEN, RECORD_LISTING_TO_TOKEN, RECORD_LISTING_COUNT_TOKEN, RECORD_LISTING_TYPE_TOKEN],
  opensLabel: [RECORD_LISTING_DATE_TOKEN],
} as const satisfies Partial<Record<RecordListingCopyKey, readonly string[]>>

export type RecordListingTemplateKey = keyof typeof RECORD_LISTING_TEMPLATES

const PLACEHOLDER = /\{[^}]*\}/g

/** Why a template is invalid, or null when it is valid (an empty value is the required rule's job). */
export function templateError(key: RecordListingTemplateKey, value: string | null | undefined): string | null {
  if (!value) {
    return null
  }

  const tokens: readonly string[] = RECORD_LISTING_TEMPLATES[key]
  const twice = tokens.find((token) => value.split(token).length !== 2)

  if (twice) {
    return `Use ${twice} exactly once`
  }

  const unknown = (value.match(PLACEHOLDER) ?? []).find((token) => !tokens.includes(token))

  return unknown ? `Unknown placeholder ${unknown}: only ${tokens.join(', ')} are filled in` : null
}

/** The template with its placeholders filled in; an empty template stays empty. */
export function fillTemplate(template: string, values: Record<string, string | number>): string {
  return Object.entries(values).reduce((text, [token, value]) => text.replace(token, String(value)), template)
}
