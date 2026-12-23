import type { BrevoAttributes, BrevoContact } from './brevo'
import { ENQUIRY_FORM_FIELDS, readFormField, type EnquiryFormField } from './enquiry-form'
import { HONEYPOT_FIELD } from './honeypot'
import { ATTRIBUTE, isEmailAddress } from './subscribe'

// Lead capture, not protection: the report body is public in the page markup and the Sanity API.
export const REPORT_ACCESS_ENDPOINT = '/api/report-access'

export const reportUnlockKey = (slug: string) => `report-unlocked:${slug}`

export const UNLOCKED_VALUE = '1'

const TEXT_FIELD_NAMES = ['firstName', 'lastName', 'company', 'email'] as const

export type ReportAccessTextField = (typeof TEXT_FIELD_NAMES)[number]

type ReportAccessFieldSpec = Extract<EnquiryFormField, { name: ReportAccessTextField }>

export const REPORT_ACCESS_FIELDS: readonly ReportAccessFieldSpec[] = TEXT_FIELD_NAMES.map((name) => {
  const field = ENQUIRY_FORM_FIELDS.find((candidate): candidate is ReportAccessFieldSpec => candidate.name === name)

  if (!field) {
    throw new Error(`Enquiry form has no ${name} field`)
  }

  return field
})

export type ReportAccessField = ReportAccessTextField | 'consent'

export const REPORT_ACCESS_FIELD_ORDER: readonly ReportAccessField[] = [
  ...REPORT_ACCESS_FIELDS.map((field) => field.name),
  'consent',
]

const MAX_SLUG_LENGTH = 200

// The report is named by slug only, so the browser can name neither another Brevo list nor an ungated report.
export type ReportAccessRequest = Record<ReportAccessTextField, string> & {
  slug: string
  consent: boolean
  [HONEYPOT_FIELD]?: string
}

export type ReportAccessResponse =
  | { status: 'success' }
  | { status: 'error'; reason: 'invalid'; fields: ReportAccessField[] }
  | { status: 'error'; reason: 'invalid-email' }
  | { status: 'error'; reason: 'failed' }

export type ReportAccess = Record<ReportAccessTextField, string> & { slug: string }

export function parseReportAccess(
  body: Record<string, unknown>,
): { access: ReportAccess; invalid: ReportAccessField[] } | null {
  const slug = readFormField(body.slug, { type: 'text', maxLength: MAX_SLUG_LENGTH })

  if (!slug || (body.consent !== undefined && typeof body.consent !== 'boolean')) {
    return null
  }

  const access: ReportAccess = { slug, firstName: '', lastName: '', company: '', email: '' }
  const invalid: ReportAccessField[] = []

  for (const field of REPORT_ACCESS_FIELDS) {
    const value = readFormField(body[field.name], field)

    if (value === null) {
      return null
    }

    access[field.name] = value

    if (!value || (field.type === 'email' && !isEmailAddress(value))) {
      invalid.push(field.name)
    }
  }

  if (body.consent !== true) {
    invalid.push('consent')
  }

  return { access, invalid }
}

export function reportGateRefusal(report: { gateEnabled: boolean | null } | null) {
  if (!report) return 'no such report'
  if (report.gateEnabled !== true) return 'gate off'

  return null
}

export const isBrevoListId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0

/** An option of the Brevo multiple-choice attribute SOURCE: Brevo drops a value that is not one. The report itself goes to RESEARCH_REPORTS and the event. */
export const REPORT_SOURCE = 'Research Report'

export const REPORT_UNLOCK_EVENT = 'research_report_unlocked'

/** The Brevo event for one unlock: which report, by title and address. */
export const reportUnlockEvent = (access: ReportAccess, title: string) => ({
  email: access.email,
  name: REPORT_UNLOCK_EVENT,
  properties: { report_title: title.replace(/\s+/g, ' ').trim(), report_slug: access.slug },
})

/** Brevo text attribute listing every report the contact unlocked, newest first, for a column in the list view. */
export const REPORTS_ATTRIBUTE = 'RESEARCH_REPORTS'
const REPORTS_SEPARATOR = '; '
const MAX_REPORTS_LENGTH = 1000

/** The contact's report list with this title first; a title already listed moves up, the oldest fall off past the limit. */
export function withReport(current: unknown, title: string): string {
  const name = title.replace(/\s+/g, ' ').replace(/;/g, ',').trim()
  const earlier = typeof current === 'string' ? current.split(REPORTS_SEPARATOR).filter((item) => item && item !== name) : []
  const list = [name, ...earlier]

  while (list.length > 1 && list.join(REPORTS_SEPARATOR).length > MAX_REPORTS_LENGTH) list.pop()

  return list.join(REPORTS_SEPARATOR).slice(0, MAX_REPORTS_LENGTH)
}

const isEmpty = (value: unknown) =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)

// Only attributes the contact lacks: whoever types an address must not overwrite a reader's details. The report list
// is the exception: it only ever grows.
export function reportAccessContact(
  access: ReportAccess,
  report: { title: string; listId: number },
  existing: BrevoContact | null,
): { email: string; attributes: BrevoAttributes; listIds: number[] } {
  const wanted: BrevoAttributes = {
    [ATTRIBUTE.firstName]: access.firstName,
    [ATTRIBUTE.lastName]: access.lastName,
    [ATTRIBUTE.company]: access.company,
    [ATTRIBUTE.source]: [REPORT_SOURCE],
  }
  const attributes = Object.fromEntries(
    Object.entries(wanted).filter(([name]) => isEmpty(existing?.attributes[name])),
  ) as BrevoAttributes
  const title = report.title.trim()

  return {
    email: access.email,
    attributes: title ? { ...attributes, [REPORTS_ATTRIBUTE]: withReport(existing?.attributes[REPORTS_ATTRIBUTE], title) } : attributes,
    listIds: [report.listId],
  }
}
