import type { BrevoAttributes, BrevoContact } from './brevo'
import { ENQUIRY_FORM_FIELDS, readFormField, type EnquiryFormField } from './enquiry-form'
import { HONEYPOT_FIELD } from './honeypot'
import { researchReportFormat } from './research-report'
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

const MAX_SOURCE_TITLE_LENGTH = 200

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

export function reportGateRefusal(report: { format: string | null; gateEnabled: boolean | null } | null) {
  if (!report) return 'no such report'
  if (researchReportFormat(report.format) !== 'web') return 'not a web report'
  if (report.gateEnabled !== true) return 'gate off'

  return null
}

export const isBrevoListId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0

export const reportSource = (title: string) =>
  `Research report: ${title.replace(/\s+/g, ' ').trim().slice(0, MAX_SOURCE_TITLE_LENGTH)}`.trim()

const isEmpty = (value: unknown) =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)

// Only attributes the contact lacks: whoever types an address must not overwrite a reader's details.
export function reportAccessContact(
  access: ReportAccess,
  report: { title: string; listId: number },
  existing: BrevoContact | null,
): { email: string; attributes: BrevoAttributes; listIds: number[] } {
  const wanted: BrevoAttributes = {
    [ATTRIBUTE.firstName]: access.firstName,
    [ATTRIBUTE.lastName]: access.lastName,
    [ATTRIBUTE.company]: access.company,
    ...(report.title.trim() && { [ATTRIBUTE.source]: [reportSource(report.title)] }),
  }
  const attributes = Object.fromEntries(
    Object.entries(wanted).filter(([name]) => isEmpty(existing?.attributes[name])),
  ) as BrevoAttributes

  return { email: access.email, attributes, listIds: [report.listId] }
}
