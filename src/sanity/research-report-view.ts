import { stegaClean, type StegaBranded } from 'next-sanity'

import { brandPath, isBrandKey, isEditorialBrandKey } from '@/brands'
import type { ArticleCardView } from '@/lib/article'
import { parseChartData } from '@/lib/charts/data'
import { isChartTypeName } from '@/lib/charts/types'
import { formatLongDate } from '@/lib/dates'
import type { AdUnits } from '@/lib/gam'
import { RESEARCH_LISTING_PATH, researchPdfHref, resolveHref, safeHref, sharedRecordHref } from '@/lib/links'
import {
  relatedResearchItems,
  type ResearchReportBody,
  type ResearchReportBodyView,
  type ResearchReportSectionId,
  type ResearchReportView,
} from '@/lib/research-report'
import { reportChapters } from '@/lib/research-report-body'
import { RESEARCH_REPORT_PAGE_COPY_KEYS, type ResearchReportPageCopy, type ResearchReportPageCopyKey } from '@/lib/research-report-copy'

import { clipDescription, sectionHeading } from './awards-programme-view'
import { toImage } from './image'
import { toPerson } from './person-view'
import type { MostReadGroupFill } from './most-read'
import type { RESEARCH_REPORT_PAGE_QUERY_RESULT, RESEARCH_REPORT_QUERY_RESULT } from './types'

export type ResearchReportData = NonNullable<StegaBranded<RESEARCH_REPORT_QUERY_RESULT>>
type CopyData = NonNullable<StegaBranded<RESEARCH_REPORT_PAGE_QUERY_RESULT>>
type RelatedReport = ResearchReportData['relatedResearchFill'][number]

const filled = <T extends string>(value: T | null | undefined): value is T => Boolean(stegaClean(value)?.trim())

/** The labels as the CMS holds them, stega kept for click-to-edit. Every label is required in the Studio. */
function toCopy(copy: CopyData): ResearchReportPageCopy {
  return Object.fromEntries(RESEARCH_REPORT_PAGE_COPY_KEYS.map((key) => [key, copy[key] ?? ''])) as ResearchReportPageCopy
}

/** The report's own path, /resource/{slug}. */
export const reportPath = (report: Pick<ResearchReportData, 'slug'>): string | null =>
  sharedRecordHref('resource', report.slug, 'clearview')

/** Plain text with its whitespace collapsed, stega removed. */
const plain = (value: string | null | undefined): string => stegaClean(value ?? '').replace(/\s+/g, ' ').trim()

/**
 * The metadata description: the standfirst, else the start of the report text cut at a word boundary. Null when the
 * report has neither.
 */
export function researchReportDescription(report: ResearchReportData): string | null {
  return plain(report.standfirst) || clipDescription(plain(report.bodyText))
}

/** An image whose missing alt falls back to a stega-clean name, since the alt goes into an attribute. */
function withAlt<I extends { alt: string }>(image: I | null, fallback: string | null | undefined): I | null {
  return image && !image.alt ? { ...image, alt: stegaClean(fallback)?.trim() ?? '' } : image
}

function hasReportContent(body: NonNullable<ResearchReportData['body']>): boolean {
  return body.some((block) =>
    block._type === 'block'
      ? (block.children ?? []).some((child) => filled(child.text))
      : block._type !== 'reportGate',
  )
}

function toReportBody(report: ResearchReportData, copy: ResearchReportPageCopy): ResearchReportBodyView | null {
  if (!report.body || !hasReportContent(report.body)) {
    return null
  }

  const body: ResearchReportBody = report.body.map((block) => {
    if (block._type !== 'chart') {
      return block
    }

    const { data, ...chart } = block
    const chartType = stegaClean(chart.chartType)
    const parsed = parseChartData(stegaClean(data))

    return {
      ...chart,
      chartType: isChartTypeName(chartType) ? chartType : null,
      series: parsed.ok ? parsed.table.series : null,
      rows: parsed.ok ? parsed.table.rows : null,
    }
  })
  const publication = stegaClean(report.publication)
  const labels = {
    firstName: copy.gateFirstNameLabel,
    lastName: copy.gateLastNameLabel,
    company: copy.gateCompanyLabel,
    email: copy.gateEmailLabel,
    consent: copy.gateConsentText,
    submit: copy.gateSubmitLabel,
    fieldError: copy.gateFieldErrorText,
    error: copy.gateErrorText,
  }

  return {
    body,
    chapters: reportChapters(body),
    contentsHeading: sectionHeading(copy.contentsHeading),
    gate: {
      enabled: report.gateEnabled === true && Object.values(labels).every(filled),
      heading: sectionHeading(copy.gateHeading),
      text: copy.gateText,
      labels,
    },
    publication: publication && isEditorialBrandKey(publication) ? publication : null,
    pdfHref: researchPdfHref(report.slug),
    pdfLabel: copy.pdfDownloadLabel,
  }
}

function toReportCard(report: RelatedReport) {
  const publishedAt = stegaClean(report.publishedAt) ?? null

  return {
    key: report._id,
    title: report.title ?? '',
    href: reportPath(report),
    publishedAt,
    date: formatLongDate(publishedAt),
    cover: withAlt(toImage(report.downloadThumbnail), report.title),
  }
}

/** A post in the group Most read list, linked to its final URL on its own publication (ClearView runs no posts). */
function toMostReadCard(post: StegaBranded<MostReadGroupFill>[number]): ArticleCardView | null {
  const brands = (post.brands ?? []).map((key) => stegaClean(key)).filter(isBrandKey)
  const href = resolveHref({ kind: 'internal', internal: { _type: 'post', slug: post.slug, brands } }, 'clearview')

  if (!href || !filled(post.title)) {
    return null
  }

  return {
    key: post._id,
    href,
    title: post.title,
    label: post.topic?.title ?? null,
    publishedAt: stegaClean(post.publishedAt) ?? null,
    image: toImage(post.image),
  }
}

/** The research report page as plain props, from the report, the labels document, the ads and the Most read list. */
export function toResearchReportView({
  report,
  copy: rawCopy,
  ads,
  mostRead,
}: {
  report: ResearchReportData
  copy: CopyData
  ads: AdUnits
  mostRead: StegaBranded<MostReadGroupFill>
}): ResearchReportView {
  const copy = toCopy(rawCopy)
  const publishedAt = stegaClean(report.publishedAt) ?? null
  const contributors = (report.authors ?? []).flatMap((person) => toPerson(person) ?? [])
  const company = report.researchPartner?.company
  const website = safeHref(company?.websiteUrl)
  const related = relatedResearchItems(report.relatedResearch, report.relatedResearchFill, {
    excludeId: report._id,
    clean: stegaClean,
  }).map(({ report: item }) => toReportCard(item))
  const mostReadItems = mostRead.map(toMostReadCard).filter((item): item is ArticleCardView => item !== null)

  const view: Omit<ResearchReportView, 'nav'> = {
    title: report.title ?? '',
    slug: stegaClean(report.slug) ?? '',
    breadcrumb: [
      { label: copy.breadcrumbHomeLabel, href: '/' },
      { label: copy.breadcrumbResearchLabel, href: brandPath('clearview', RESEARCH_LISTING_PATH) },
    ],
    typeLabel: copy.typeLabel,
    edition: filled(report.edition) ? report.edition : null,
    publishedAt,
    date: formatLongDate(publishedAt),
    standfirst: filled(report.standfirst) ? report.standfirst : null,
    cover: withAlt(toImage(report.downloadThumbnail), report.title),
    report: toReportBody(report, copy),
    contributors:
      contributors.length > 0 ? { heading: sectionHeading(rawCopy.contributorsHeading), people: contributors } : null,
    researchPartner:
      company && filled(company.title)
        ? {
            heading: sectionHeading(rawCopy.researchPartnerHeading),
            name: company.title,
            logo: withAlt(toImage(company.logo), company.title),
            description: filled(report.researchPartner?.description) ? report.researchPartner.description : null,
            // The website only: a site-relative or mailto value is not a company's site.
            profile: website && /^https?:\/\//i.test(website) ? { label: copy.companyProfileLabel, href: website } : null,
          }
        : null,
    relatedResearch: related.length > 0 ? { heading: sectionHeading(rawCopy.relatedResearchHeading), items: related } : null,
    mostRead: mostReadItems.length > 0 ? { heading: sectionHeading(rawCopy.mostReadHeading), items: mostReadItems } : null,
    ads: { top: ads.top, side: ads.side },
  }

  // The report's chapters, then one link per section that has content, in page order.
  const sections: [ResearchReportSectionId, unknown, ResearchReportPageCopyKey][] = [
    ['contributors', view.contributors, 'navContributorsLabel'],
    ['research-partner', view.researchPartner, 'navResearchPartnerLabel'],
    ['related-research', view.relatedResearch, 'navRelatedResearchLabel'],
  ]
  const chapters = (view.report?.chapters ?? []).map(({ id, label }) => ({ id, label }))
  const links = sections.flatMap(([id, section, label]) => (section ? [{ id, label: copy[label] }] : []))

  return { ...view, nav: [...chapters, ...links] }
}
