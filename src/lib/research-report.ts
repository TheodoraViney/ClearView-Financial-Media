import type { StegaBranded } from 'next-sanity'

import type { EditorialBrandKey } from '@/brands'
import type { BreadcrumbItem } from '@/components/ui/Breadcrumb'
import type { MediaImage } from '@/components/ui/Media'
import type { ChartTable, ChartTypeName } from '@/lib/charts/types'
import type { RESEARCH_REPORT_QUERY_RESULT } from '@/sanity/types'

import type { ArticleCardView } from './article'
import type { HeadingView } from './awards-programme'
import type { AdUnitView } from './gam'
import type { PersonView } from './person'
import type { ReportChapter } from './research-report-body'

/*
 * The research report page (/resource/{slug}) on ClearView Publishing. Pure: type imports only, so the Studio panel
 * and the site share it.
 */

/** Reports in the "Related research" list: the editor's picks, then the automatic fill. */
export const RELATED_RESEARCH_COUNT = 3

/** The report fields the related research selection reads (RELATED_RESEARCH in fragments.ts). */
export type RelatedResearchFields = { _id: string; title: string | null }

/** A document id without its `drafts.` or version prefix, so a draft and its published document compare equal. */
export const publishedId = (id: string): string => id.replace(/^(drafts|versions\.[^.]+)\./, '')

/**
 * The "Related research" list, up to RELATED_RESEARCH_COUNT reports, shared by the site and the Studio panel:
 * - the editor's picks first, in their order. A pick of the page's own report (`excludeId`), a repeated report, or one
 *   that is unpublished (null) or untitled is skipped;
 * - then `others` (RELATED_RESEARCH_FILL: research reports, newest first), skipping the page's own report and the
 *   picked ones.
 * `clean` strips stega from a string before it is checked (identity outside draft mode).
 */
export function relatedResearchItems<R extends RelatedResearchFields>(
  picks: (R | null)[] | null | undefined,
  others: R[],
  { excludeId, clean = (value) => value }: { excludeId: string | null; clean?: (value: string) => string },
): { report: R; picked: boolean }[] {
  const filled = (value: string | null | undefined): value is string => Boolean(value && clean(value).trim())
  const seen = new Set<string>(excludeId ? [publishedId(excludeId)] : [])
  const items: { report: R; picked: boolean }[] = []

  const add = (report: R | null, picked: boolean) => {
    if (!report || !filled(report.title) || seen.has(report._id) || items.length >= RELATED_RESEARCH_COUNT) {
      return
    }

    seen.add(report._id)
    items.push({ report, picked })
  }

  for (const pick of picks ?? []) {
    add(pick, true)
  }

  for (const report of others) {
    add(report, false)
  }

  return items
}

/** The report page's own sections after the report's chapters, by their anchor ids, in page order. */
export const RESEARCH_REPORT_SECTIONS = ['contributors', 'research-partner', 'related-research'] as const

export type ResearchReportSectionId = (typeof RESEARCH_REPORT_SECTIONS)[number]

/** A block array, or null for an empty one or any other value (a string left from before the rich text change). */
export const blocksOrNull = <T>(value: T[] | null | undefined): T[] | null =>
  Array.isArray(value) && value.length > 0 ? value : null

export type LinkView = { label: string; href: string }

export type ResearchReportCardView = {
  key: string
  title: string
  href: string | null
  /** ISO date-time and its display form. */
  publishedAt: string | null
  date: string | null
  cover: MediaImage | null
}

type QueriedBodyBlock = NonNullable<NonNullable<StegaBranded<RESEARCH_REPORT_QUERY_RESULT>>['body']>[number]

export type ResearchReportBodyBlock = QueriedBodyBlock extends infer Block
  ? Block extends { _type: 'chart' }
    ? Omit<Block, 'chartType' | 'data'> & {
        chartType: ChartTypeName | null
        series: ChartTable['series'] | null
        rows: ChartTable['rows'] | null
      }
    : Block
  : never

export type ResearchReportBody = ResearchReportBodyBlock[]

export type ResearchReportBodyView = {
  body: ResearchReportBody
  chapters: ReportChapter[]
  contentsHeading: HeadingView
  gate: {
    enabled: boolean
    heading: HeadingView
    text: string
    labels: {
      firstName: string
      lastName: string
      company: string
      email: string
      consent: string
      submit: string
      fieldError: string
      error: string
    }
  }
  publication: EditorialBrandKey | null
  pdfHref: string | null
  pdfLabel: string
}

/** The research report page (/resource/{slug}) as plain props. A section without content is null, its nav link too. */
export type ResearchReportView = {
  title: string
  slug: string
  breadcrumb: BreadcrumbItem[]
  typeLabel: string
  edition: string | null
  publishedAt: string | null
  date: string | null
  standfirst: string | null
  cover: MediaImage | null
  nav: { id: string; label: string }[]
  /** The contributors as cards with their photos; a card opens the biography when there is one. */
  contributors: { heading: HeadingView; people: PersonView[] } | null
  researchPartner: {
    heading: HeadingView
    name: string
    logo: MediaImage | null
    description: string | null
    profile: LinkView | null
  } | null
  relatedResearch: { heading: HeadingView; items: ResearchReportCardView[] } | null
  report: ResearchReportBodyView | null
  mostRead: { heading: HeadingView; items: ArticleCardView[] } | null
  ads: { top: AdUnitView | null; side: AdUnitView | null }
}
