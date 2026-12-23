import { stegaClean, type StegaBranded } from 'next-sanity'

import { brandPath } from '@/brands'
import type { Definition } from '@/components/ui/DefinitionList'
import {
  categoryGroupLabel,
  otherProgrammeEditions,
  winnerName,
  type AwardCategoryView,
  type AwardYearView,
  type OtherProgrammeView,
} from '@/lib/award-category'
import {
  AWARD_CATEGORY_PAGE_COPY_KEYS,
  winnerLabel,
  type AwardCategoryPageCopy,
  type AwardCategoryPageCopyKey,
} from '@/lib/award-category-copy'
import { EDITION_STATUS_COPY_KEYS, type EditionStatusCopy } from '@/lib/awards-programme-copy'
import { editionStatus, editionStatusLabelKey } from '@/lib/awards-status'
import { countryName } from '@/lib/countries'
import { formatDateRange } from '@/lib/dates'
import type { AdUnits } from '@/lib/gam'
import { AWARDS_LISTING_PATH, companyHref, sharedRecordHref } from '@/lib/links'

import { toImage } from './image'
import type {
  AWARD_CATEGORY_PAGE_QUERY_RESULT,
  AWARD_CATEGORY_QUERY_RESULT,
  OTHER_AWARDS_QUERY_RESULT,
} from './types'

type CategoryData = StegaBranded<AWARD_CATEGORY_QUERY_RESULT>
type OthersData = StegaBranded<OTHER_AWARDS_QUERY_RESULT>
type CopyData = StegaBranded<AWARD_CATEGORY_PAGE_QUERY_RESULT>
type Category = NonNullable<CategoryData>
type Edition = Category['editions'][number]
type SidebarEdition = OthersData[number]
type Pick = NonNullable<NonNullable<CopyData>['otherProgrammes']>[number]
type StatusesData = NonNullable<NonNullable<CopyData>['statuses']>

const filled = <T extends string>(value: T | null | undefined): value is T => Boolean(stegaClean(value)?.trim())

/** The labels as the CMS holds them, stega kept for click-to-edit. Every label is required in the Studio. */
function toCopy(copy: NonNullable<CopyData>): AwardCategoryPageCopy {
  return Object.fromEntries(AWARD_CATEGORY_PAGE_COPY_KEYS.map((key) => [key, copy[key] ?? ''])) as AwardCategoryPageCopy
}

/**
 * The sidebar's status labels, from the awards programme page document. Every label is required in the Studio. Also
 * used by the awards programme page.
 */
export function toStatuses(statuses: StatusesData): EditionStatusCopy {
  return Object.fromEntries(EDITION_STATUS_COPY_KEYS.map((key) => [key, statuses[key] ?? ''])) as EditionStatusCopy
}

/**
 * Whether the category page exists: the category has a winner in at least one edition of the programme. A category
 * the programme never awarded is a 404, even with copy entered for it (the Studio offers only awarded categories).
 */
export function isAwardedCategory(category: CategoryData): category is Category & {
  programme: NonNullable<Category['programme']>
} {
  return Boolean(category?.programme && category.editions.length > 0)
}

/** The winners grouped by award year (the edition's start date), newest first. */
function toYears(editions: Edition[], template: string, engagementSlug: string | null): AwardYearView[] {
  const years = new Map<string, NonNullable<Edition['winners']>>()

  for (const edition of editions) {
    const year = stegaClean(edition.startDate)?.slice(0, 4)

    if (year && /^\d{4}$/.test(year)) {
      // Row keys are unique within one edition only, and a year can hold two editions: prefix the edition id.
      const rows = (edition.winners ?? []).map((row) => ({ ...row, _key: `${edition._id}-${row._key}` }))

      years.set(year, [...(years.get(year) ?? []), ...rows])
    }
  }

  return [...years].map(([year, rows]) => {
    const winners = rows.filter((row) => row.company?.title)
    // One year can split a category across groups (e.g. Greater China and South-East Asia): the group then tells
    // the winners apart. Compared case-insensitively, as the migrated groups mix capitals.
    const groups = new Set(winners.map((row) => stegaClean(row.categoryGroup)?.trim().toLowerCase() ?? ''))

    return {
      year,
      label: winnerLabel(template, year),
      winners: winners.map((row) => ({
        key: row._key,
        name: winnerName(row) ?? row.company?.title ?? '',
        href: companyHref(engagementSlug, row.company?.slug, 'clearview'),
        logo: toImage(row.company?.logo),
        note: groups.size > 1 && filled(row.categoryGroup) ? categoryGroupLabel(row.categoryGroup) : null,
      })),
    }
  })
}

function toDetails(category: Category, copy: AwardCategoryPageCopy): Definition[] {
  const rows: [field: 'eligibility' | 'recognises' | 'judging', label: AwardCategoryPageCopyKey][] = [
    ['eligibility', 'eligibilityLabel'],
    ['recognises', 'recognisesLabel'],
    ['judging', 'judgingLabel'],
  ]

  return rows.flatMap(([field, label]) => {
    const value = category[field]

    return filled(value) ? [{ key: field, label: copy[label], value }] : []
  })
}

function toOtherProgramme(edition: SidebarEdition, title: string, statuses: EditionStatusCopy, today: string): OtherProgrammeView {
  const status = editionStatus(
    {
      nominationsOpeningDate: stegaClean(edition.nominationsOpeningDate),
      nominationsClosingDate: stegaClean(edition.nominationsClosingDate),
      startDate: stegaClean(edition.startDate),
      // The sidebar keeps a past pick without a status, so winners are not looked at here.
      hasWinners: false,
    },
    today,
  )
  const place = countryName(stegaClean(edition.country))
  // "Hide the date and time on the page" leaves the ceremony date out, as on the edition's own page and the listings.
  const dates = stegaClean(edition.hideDateTime) ? null : formatDateRange(stegaClean(edition.startDate), stegaClean(edition.endDate))

  return {
    key: edition._id,
    title,
    href: sharedRecordHref('awardsProgramme', edition.slug, 'clearview'),
    status: status ? statuses[editionStatusLabelKey(status, stegaClean(edition.publicAnnouncement))] : null,
    highlight: status === 'submissionsOpen',
    meta: [place, dates].filter((part): part is string => Boolean(part)),
  }
}

/**
 * Other awards programmes: the shared selection (otherProgrammeEditions), without the page's own programme. Also used
 * by the awards programme page.
 */
export function toOtherProgrammes(
  picks: Pick[] | null | undefined,
  others: OthersData,
  pageProgrammeId: string,
  statuses: EditionStatusCopy,
  today: string,
): OtherProgrammeView[] {
  return otherProgrammeEditions(picks, others, { today, excludeProgramme: pageProgrammeId, clean: stegaClean }).map(
    ({ edition, title }) => toOtherProgramme(edition, title, statuses, today),
  )
}

/**
 * The award category page as plain props. `category` must have passed `isAwardedCategory`; `statuses` are the status
 * labels from the awards programme page document.
 */
export function toAwardCategoryView({
  category,
  others,
  copy: rawCopy,
  statuses,
  ads,
  today,
}: {
  category: Category & { programme: NonNullable<Category['programme']> }
  others: OthersData
  copy: NonNullable<CopyData>
  statuses: StatusesData
  ads: AdUnits
  today: string
}): AwardCategoryView {
  const copy = toCopy(rawCopy)
  const title = category.title ?? ''
  const latest = category.editions[0]
  // The latest edition's group(s), once each whatever the capitals; the category's indicative group otherwise.
  const groupKeys = new Set<string>()
  const editionGroups = (latest?.winners ?? []).map((row) => row.categoryGroup).filter(filled).filter((group) => {
    const key = stegaClean(group).trim().toLowerCase()
    const isNew = !groupKeys.has(key)

    groupKeys.add(key)

    return isNew
  })
  const groups = (editionGroups.length > 0 ? editionGroups : [category.categoryGroup].filter(filled)).map(categoryGroupLabel)

  return {
    title,
    breadcrumb: [
      { label: copy.breadcrumbHomeLabel, href: '/' },
      { label: copy.breadcrumbAwardsLabel, href: brandPath('clearview', AWARDS_LISTING_PATH) },
      { label: title },
    ],
    edition: latest?.title ? { title: latest.title, href: sharedRecordHref('awardsProgramme', latest.slug, 'clearview') } : null,
    groups,
    description: filled(category.description) ? category.description : null,
    details: toDetails(category, copy),
    years: toYears(category.editions, copy.winnerLabel, category.companyEngagementSlug),
    otherProgrammes: {
      heading: filled(rawCopy.otherProgrammesHeading) ? { as: 'h2', text: rawCopy.otherProgrammesHeading } : null,
      items: toOtherProgrammes(rawCopy.otherProgrammes, others, category.programme._id, toStatuses(statuses), today),
    },
    copy,
    ads: { top: ads.top, side: ads.side },
  }
}
