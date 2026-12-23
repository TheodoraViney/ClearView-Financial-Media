import 'server-only'

import type { NextRequest } from 'next/server'

import { RESEARCH_REPORT_PAGE_ID, type BrandKey } from '@/brands'
import { client } from '@/sanity/client'
import { REPORT_ACCESS_QUERY } from '@/sanity/queries'
import type { REPORT_ACCESS_QUERY_RESULT } from '@/sanity/types'

import { BrevoError, getContact, isInvalidEmailError, trackEvent, upsertContact, type BrevoContact } from './brevo'
import { isFilled, isSameOrigin, readJsonBody, resolveRequestBrand } from './form-request'
import { HONEYPOT_FIELD } from './honeypot'
import {
  isBrevoListId,
  parseReportAccess,
  reportAccessContact,
  reportGateRefusal,
  reportUnlockEvent,
  type ReportAccess,
  type ReportAccessField,
  type ReportAccessResponse,
} from './report-access'
import { maskEmails } from './subscribe-contact'
import { passesTurnstile } from './turnstile-server'

const REPORT_BRAND: BrandKey = 'clearview'

export type ReportGateRecord = REPORT_ACCESS_QUERY_RESULT

export type ReportAccessDeps = {
  loadGate: (slug: string) => Promise<ReportGateRecord>
  getContact: (email: string) => Promise<BrevoContact | null>
  upsertContact: typeof upsertContact
  trackEvent: typeof trackEvent
}

async function loadGate(slug: string) {
  return client
    .withConfig({ useCdn: false, stega: false })
    .fetch(
      REPORT_ACCESS_QUERY,
      { slug, researchReportPageId: RESEARCH_REPORT_PAGE_ID },
      { perspective: 'published', cache: 'no-store' },
    )
}

const DEFAULT_DEPS: ReportAccessDeps = { loadGate, getContact, upsertContact, trackEvent }

export type ReportAccessAnswer = { status: number; body: ReportAccessResponse }

const success: ReportAccessAnswer = { status: 200, body: { status: 'success' } }

const invalid = (fields: ReportAccessField[]): ReportAccessAnswer => ({
  status: 400,
  body: { status: 'error', reason: 'invalid', fields },
})

const invalidEmail: ReportAccessAnswer = { status: 400, body: { status: 'error', reason: 'invalid-email' } }

const failure = (status: number): ReportAccessAnswer => ({ status, body: { status: 'error', reason: 'failed' } })

const respond = ({ status, body }: ReportAccessAnswer) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

function log(brand: BrandKey | null, context: string, error?: unknown) {
  const prefix = `[report-access] ${brand ?? 'unknown host'} ${context}`

  if (error instanceof BrevoError) {
    console.error(`${prefix}: Brevo ${error.status} ${error.code ?? ''} ${maskEmails(error.message)}`)
  } else if (error !== undefined) {
    console.error(`${prefix}:`, error instanceof Error ? maskEmails(error.message) : error)
  } else {
    console.error(prefix)
  }
}

export async function handleReportAccess(request: NextRequest, deps: ReportAccessDeps = DEFAULT_DEPS): Promise<Response> {
  const { host, hostBrand, brand } = resolveRequestBrand(request)

  if (brand !== REPORT_BRAND) {
    return respond(failure(404))
  }

  if (!isSameOrigin(request.headers.get('origin'), host, hostBrand)) {
    log(brand, 'refused: origin')
    return respond(failure(403))
  }

  const body = await readJsonBody(request)

  if (!body) {
    log(brand, 'refused: body')
    return respond(failure(400))
  }

  // Answered as a success so the bot learns nothing.
  if (isFilled(body[HONEYPOT_FIELD])) {
    return respond(success)
  }

  if (!(await passesTurnstile(request))) {
    log(brand, 'refused: bot check')
    return respond(failure(403))
  }

  const parsed = parseReportAccess(body)

  if (!parsed) {
    log(brand, 'refused: malformed field')
    return respond(failure(400))
  }

  if (parsed.invalid.length > 0) {
    return respond(invalid(parsed.invalid))
  }

  return respond(await grantReportAccess(parsed.access, deps))
}

export async function grantReportAccess(access: ReportAccess, deps: ReportAccessDeps): Promise<ReportAccessAnswer> {
  let gate: ReportGateRecord

  try {
    gate = await deps.loadGate(access.slug)
  } catch (error) {
    log(REPORT_BRAND, `${access.slug} reading the report failed`, error)
    return failure(502)
  }

  const refusal = reportGateRefusal(gate.report)

  if (refusal || !gate.report) {
    log(REPORT_BRAND, `${access.slug} refused: ${refusal}`)
    return failure(404)
  }

  if (!isBrevoListId(gate.listId)) {
    log(REPORT_BRAND, `${access.slug} refused: Resource page texts have no gate Brevo list`)
    return failure(503)
  }

  try {
    const contact = await deps.getContact(access.email)

    await deps.upsertContact(
      reportAccessContact(access, { title: gate.report.title ?? '', listId: gate.listId }, contact),
    )
  } catch (error) {
    if (isInvalidEmailError(error)) {
      return invalidEmail
    }

    log(REPORT_BRAND, `${access.slug} Brevo failed`, error)
    return failure(502)
  }

  // SOURCE keeps a contact's first source only: each unlock is also an event. The reader is in whatever it answers.
  try {
    await deps.trackEvent(reportUnlockEvent(access, gate.report.title ?? ''))
  } catch (error) {
    log(REPORT_BRAND, `${access.slug} Brevo event failed`, error)
  }

  return success
}
