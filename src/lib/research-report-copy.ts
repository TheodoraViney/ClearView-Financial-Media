/*
 * Visible labels of the research report page, edited in the "Resource page texts" document (Resources folder in the
 * Studio). The design texts live only as the fields' initial values in the schema; the page renders the stored
 * values. Section headings are plain strings, read separately and rendered as h2.
 * Screen-reader-only text stays in code. Pure: no Sanity or Next imports.
 */

export const RESEARCH_REPORT_PAGE_COPY_KEYS = [
  'breadcrumbHomeLabel',
  'breadcrumbResearchLabel',
  'typeLabel',
  'companyProfileLabel',
  'navContributorsLabel',
  'navResearchPartnerLabel',
  'navRelatedResearchLabel',
  'contentsHeading',
  'pdfDownloadLabel',
  'gateHeading',
  'gateText',
  'gateFirstNameLabel',
  'gateLastNameLabel',
  'gateCompanyLabel',
  'gateEmailLabel',
  'gateConsentText',
  'gateSubmitLabel',
  'gateFieldErrorText',
  'gateErrorText',
] as const

export type ResearchReportPageCopyKey = (typeof RESEARCH_REPORT_PAGE_COPY_KEYS)[number]

export type ResearchReportPageCopy = Record<ResearchReportPageCopyKey, string>
