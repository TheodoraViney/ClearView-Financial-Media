import type { BrevoAttributes, BrevoContact } from './brevo'
import { ENQUIRY_FORM_FIELDS, readFormField, type EnquiryFormField } from './enquiry-form'
import { HONEYPOT_FIELD } from './honeypot'
import { researchReportFormat } from './research-report'
import { ATTRIBUTE, isEmailAddress } from './subscribe'

/**
 * The research report email gate, shared by the browser form (src/components/report/ReportGate.client.tsx) and
 * `POST /api/report-access` (src/lib/report-access-server.ts). Pure: no server-only code.
 *
 * The gate is lead capture, not protection: the body is in the page markup and in the public Sanity API whatever
 * happens here. A success sets the unlock flag in the visitor's localStorage; nothing on the server remembers it.
 */

export const REPORT_ACCESS_ENDPOINT = '/api/report-access'

/** The localStorage key of a report's unlock flag; the value is UNLOCKED_VALUE. */
export const reportUnlockKey = (slug: string) => `report-unlocked:${slug}`

export const UNLOCKED_VALUE = '1'

const TEXT_FIELD_NAMES = ['firstName', 'lastName', 'company', 'email'] as const

export type ReportAccessTextField = (typeof TEXT_FIELD_NAMES)[number]

type ReportAccessFieldSpec = Extract<EnquiryFormField, { name: ReportAccessTextField }>

/** The gate's text fields in form order, with the Sponsorship enquiry form's limits and autocomplete tokens. */
export const REPORT_ACCESS_FIELDS: readonly ReportAccessFieldSpec[] = TEXT_FIELD_NAMES.map((name) => {
  const field = ENQUIRY_FORM_FIELDS.find((candidate): candidate is ReportAccessFieldSpec => candidate.name === name)

  if (!field) {
    throw new Error(`Enquiry form has no ${name} field`)
  }

  return field
})

/** Every control the form and the route check, in form order. */
export type ReportAccessField = ReportAccessTextField | 'consent'

export const REPORT_ACCESS_FIELD_ORDER: readonly ReportAccessField[] = [
  ...REPORT_ACCESS_FIELDS.map((field) => field.name),
  'consent',
]

// A slug is far shorter; anything longer is not one.
const MAX_SLUG_LENGTH = 200

const MAX_SOURCE_TITLE_LENGTH = 200

/**
 * What the gate posts, as JSON. The report is named by its slug only: the server reads its title, its switches and the
 * Brevo list itself, so the browser can name neither another list nor a report without a gate.
 */
export type ReportAccessRequest = Record<ReportAccessTextField, string> & {
  slug: string
  consent: boolean
  /** The honeypot: empty for people. */
  [HONEYPOT_FIELD]?: string
}

/** The route's answer. Any other failure, a firewall 429 or a network error included, reads as `failed`. */
export type ReportAccessResponse =
  | { status: 'success' }
  | { status: 'error'; reason: 'invalid'; fields: ReportAccessField[] }
  | { status: 'error'; reason: 'invalid-email' }
  | { status: 'error'; reason: 'failed' }

/** A checked request: every field trimmed and present. */
export type ReportAccess = Record<ReportAccessTextField, string> & { slug: string }

/**
 * The body as a request: null when anything has a shape the form never sends (a missing slug, a non-string field, one
 * over its limit, a consent that is not a boolean); else the values and the fields a person got wrong, in form order.
 */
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

/** Why a report takes no unlock, or null when it does: it exists, it is a web report and its gate is on. */
export function reportGateRefusal(report: { format: string | null; gateEnabled: boolean | null } | null) {
  if (!report) return 'no such report'
  if (researchReportFormat(report.format) !== 'web') return 'not a web report'
  if (report.gateEnabled !== true) return 'gate off'

  return null
}

export const isBrevoListId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0

/** SOURCE naming the report, e.g. "Research report: Family Office Fintech 2026". */
export const reportSource = (title: string) =>
  `Research report: ${title.replace(/\s+/g, ' ').trim().slice(0, MAX_SOURCE_TITLE_LENGTH)}`.trim()

const isEmpty = (value: unknown) =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)

/**
 * The Brevo upsert for an unlock: the contact joins the gate list at once, no confirmation email. Each attribute is
 * sent only when the contact has no value for it yet, so whoever types an address can fill a new contact but never
 * overwrite a reader's name, company or first SOURCE without that reader's click. SOURCE is a list, as the signup sets it.
 */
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
