import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test'

import {
  parseReportAccess,
  reportAccessContact,
  reportGateRefusal,
  REPORT_SOURCE,
  reportUnlockKey,
  withReport,
  type ReportAccess,
} from './report-access'

mock.module('server-only', () => ({}))
mock.module('@/sanity/client', () => ({ client: {} }))

const { NextRequest } = await import('next/server')
const { grantReportAccess, handleReportAccess } = await import('./report-access-server')
type Deps = Parameters<typeof grantReportAccess>[1]
type GateRecord = Awaited<ReturnType<Deps['loadGate']>>

const VALID = {
  slug: 'family-office-fintech-2026',
  firstName: 'Jane',
  lastName: 'Doe',
  company: 'Acme',
  email: 'jane@example.com',
  consent: true,
}

const ACCESS: ReportAccess = {
  slug: VALID.slug,
  firstName: 'Jane',
  lastName: 'Doe',
  company: 'Acme',
  email: 'jane@example.com',
}

const OPEN_REPORT = { title: 'Family Office Fintech 2026', gateEnabled: true }

const OPEN_GATE: GateRecord = { report: OPEN_REPORT, listId: 42 }

describe('parseReportAccess', () => {
  test('accepts a complete body, trimmed and without control characters', () => {
    expect(parseReportAccess({ ...VALID, firstName: '  Ja\u0007ne ', email: ' jane@example.com ' })).toEqual({
      access: ACCESS,
      invalid: [],
    })
  })

  test('lists every field a person got wrong, in form order', () => {
    expect(parseReportAccess({ slug: VALID.slug, email: 'not-an-address', consent: false })?.invalid).toEqual([
      'firstName',
      'lastName',
      'company',
      'email',
      'consent',
    ])
  })

  test('a missing consent is a consent error', () => {
    expect(parseReportAccess({ ...VALID, consent: undefined })?.invalid).toEqual(['consent'])
  })

  test.each([
    ['no slug', { ...VALID, slug: '' }],
    ['a slug that is not a string', { ...VALID, slug: 7 }],
    ['an over-long slug', { ...VALID, slug: 'a'.repeat(201) }],
    ['a field that is not a string', { ...VALID, firstName: ['Jane'] }],
    ['a field over its limit', { ...VALID, company: 'x'.repeat(201) }],
    ['a consent that is not a boolean', { ...VALID, consent: 'on' }],
  ])('refuses %s as malformed', (_name, body) => {
    expect(parseReportAccess(body)).toBeNull()
  })
})

describe('reportGateRefusal', () => {
  test.each([
    [null, 'no such report'],
    [{ gateEnabled: null }, 'gate off'],
    [{ gateEnabled: false }, 'gate off'],
    [{ gateEnabled: true }, null],
  ])('%p -> %p', (report, refusal) => {
    expect(reportGateRefusal(report)).toBe(refusal)
  })
})

describe('reportAccessContact', () => {
  const report = { title: '  Family Office\nFintech 2026 ', listId: 42 }

  test('a new contact gets every attribute and joins the list', () => {
    expect(reportAccessContact(ACCESS, report, null)).toEqual({
      email: 'jane@example.com',
      attributes: {
        FIRSTNAME: 'Jane',
        LASTNAME: 'Doe',
        COMPANY_NAME: 'Acme',
        SOURCE: ['Research Report'],
        RESEARCH_REPORTS: 'Family Office Fintech 2026',
      },
      listIds: [42],
    })
  })

  test('an existing contact keeps every value it has and gets only what it lacks', () => {
    const existing = {
      attributes: { FIRSTNAME: 'Janet', LASTNAME: '', SOURCE: ['Newsletter Signup'] },
      listIds: [7],
      emailBlacklisted: false,
      modifiedAt: null,
    }

    expect(reportAccessContact(ACCESS, report, existing).attributes).toEqual({
      LASTNAME: 'Doe',
      COMPANY_NAME: 'Acme',
      RESEARCH_REPORTS: 'Family Office Fintech 2026',
    })
  })

  test('the report list grows with every report, newest first', () => {
    const existing = {
      attributes: { RESEARCH_REPORTS: 'Tech Trends 2024; Family Office Fintech 2026' },
      listIds: [42],
      emailBlacklisted: false,
      modifiedAt: null,
    }

    expect(reportAccessContact(ACCESS, report, existing).attributes.RESEARCH_REPORTS).toBe(
      'Family Office Fintech 2026; Tech Trends 2024',
    )
  })

  test('without a title SOURCE is still the report option, and no report is listed', () => {
    const { attributes } = reportAccessContact(ACCESS, { title: ' ', listId: 42 }, null)

    expect(attributes.SOURCE).toEqual(['Research Report'])
    expect(attributes).not.toHaveProperty('RESEARCH_REPORTS')
  })
})

test('withReport keeps titles apart and drops the oldest past the limit', () => {
  expect(withReport(undefined, 'A; B')).toBe('A, B')
  expect(withReport('B; A', 'A')).toBe('A; B')

  const full = withReport(Array.from({ length: 20 }, (_, i) => `${i}`.padEnd(90, 'x')).join('; '), 'New')

  expect(full.length).toBeLessThanOrEqual(1000)
  expect(full.startsWith('New; 0')).toBe(true)
  expect(full.includes('19'.padEnd(90, 'x'))).toBe(false)
})

test('REPORT_SOURCE and reportUnlockKey', () => {
  expect(REPORT_SOURCE).toBe('Research Report')
  expect(reportUnlockKey('my-report')).toBe('report-unlocked:my-report')
})

type Call = { url: string; method: string; body: unknown; apiKey: string | null }

const realFetch = globalThis.fetch
const realConsoleError = console.error
const savedEnv = { brevo: process.env.BREVO_API_KEY, turnstile: process.env.TURNSTILE_SECRET_KEY }
let calls: Call[] = []

function stubFetch(answer: (call: Call) => Response) {
  calls = []
  globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      apiKey: new Headers(init?.headers).get('api-key'),
    }

    calls.push(call)
    return answer(call)
  }) as unknown as typeof fetch
}

const json = (status: number, body: unknown) => Response.json(body, { status })

async function brevoDeps(gate: GateRecord = OPEN_GATE): Promise<Deps> {
  const brevo = await import('./brevo')

  return {
    loadGate: async () => gate,
    getContact: brevo.getContact,
    upsertContact: brevo.upsertContact,
    trackEvent: brevo.trackEvent,
  }
}

beforeEach(() => {
  process.env.BREVO_API_KEY = 'test-key'
  delete process.env.TURNSTILE_SECRET_KEY
  console.error = mock(() => undefined)
})

afterEach(() => {
  globalThis.fetch = realFetch
  console.error = realConsoleError
  if (savedEnv.brevo === undefined) delete process.env.BREVO_API_KEY
  else process.env.BREVO_API_KEY = savedEnv.brevo
  if (savedEnv.turnstile !== undefined) process.env.TURNSTILE_SECRET_KEY = savedEnv.turnstile
})

describe('grantReportAccess', () => {
  test('a new reader is created in the gate list with no double opt-in', async () => {
    stubFetch((call) => (call.method === 'GET' ? json(404, { code: 'document_not_found' }) : new Response(null, { status: 201 })))

    expect(await grantReportAccess(ACCESS, await brevoDeps())).toEqual({ status: 200, body: { status: 'success' } })
    expect(calls).toEqual([
      {
        url: 'https://api.brevo.com/v3/contacts/jane%40example.com?identifierType=email_id',
        method: 'GET',
        body: undefined,
        apiKey: 'test-key',
      },
      {
        url: 'https://api.brevo.com/v3/contacts',
        method: 'POST',
        body: {
          email: 'jane@example.com',
          attributes: {
            FIRSTNAME: 'Jane',
            LASTNAME: 'Doe',
            COMPANY_NAME: 'Acme',
            SOURCE: ['Research Report'],
            RESEARCH_REPORTS: 'Family Office Fintech 2026',
          },
          listIds: [42],
          updateEnabled: true,
        },
        apiKey: 'test-key',
      },
      {
        url: 'https://api.brevo.com/v3/events',
        method: 'POST',
        body: {
          event_name: 'research_report_unlocked',
          identifiers: { email_id: 'jane@example.com' },
          event_properties: { report_title: 'Family Office Fintech 2026', report_slug: 'family-office-fintech-2026' },
        },
        apiKey: 'test-key',
      },
    ])
    expect(calls.some((call) => call.url.includes('doubleOptin'))).toBe(false)
  })

  test('every unlock of an existing reader is an event, whatever SOURCE holds', async () => {
    stubFetch((call) =>
      call.method === 'GET'
        ? json(200, { attributes: { SOURCE: ['Newsletter Signup'] }, listIds: [42] })
        : new Response(null, { status: 204 }),
    )

    expect((await grantReportAccess(ACCESS, await brevoDeps())).status).toBe(200)
    expect(calls[2].url).toBe('https://api.brevo.com/v3/events')
    expect(calls[2].body).toMatchObject({ event_properties: { report_slug: 'family-office-fintech-2026' } })
  })

  test('a failed event still unlocks the report', async () => {
    stubFetch((call) =>
      call.url.endsWith('/events')
        ? json(500, { code: 'internal', message: 'down' })
        : call.method === 'GET'
          ? json(404, {})
          : new Response(null, { status: 201 }),
    )

    expect(await grantReportAccess(ACCESS, await brevoDeps())).toEqual({ status: 200, body: { status: 'success' } })
  })

  test('an existing reader joins the list without losing their values', async () => {
    stubFetch((call) =>
      call.method === 'GET'
        ? json(200, { attributes: { FIRSTNAME: 'Janet', LASTNAME: 'Doe', SOURCE: ['Newsletter Signup'] }, listIds: [7] })
        : new Response(null, { status: 204 }),
    )

    expect((await grantReportAccess(ACCESS, await brevoDeps())).status).toBe(200)
    expect(calls[1].body).toEqual({
      email: 'jane@example.com',
      attributes: { COMPANY_NAME: 'Acme', RESEARCH_REPORTS: 'Family Office Fintech 2026' },
      listIds: [42],
      updateEnabled: true,
    })
  })

  test('without BREVO_API_KEY nothing is sent and the unlock fails', async () => {
    delete process.env.BREVO_API_KEY
    stubFetch(() => new Response(null, { status: 201 }))

    expect(await grantReportAccess(ACCESS, await brevoDeps())).toEqual({
      status: 502,
      body: { status: 'error', reason: 'failed' },
    })
    expect(calls).toEqual([])
  })

  test('a Brevo failure fails the unlock and sends no event', async () => {
    stubFetch((call) => (call.method === 'GET' ? json(404, {}) : json(500, { code: 'internal', message: 'down' })))

    expect((await grantReportAccess(ACCESS, await brevoDeps())).body).toEqual({ status: 'error', reason: 'failed' })
    expect(calls.some((call) => call.url.endsWith('/events'))).toBe(false)
  })

  test('an address Brevo refuses is an email error', async () => {
    stubFetch((call) =>
      call.method === 'GET'
        ? json(404, {})
        : json(400, { code: 'invalid_parameter', message: 'Invalid email address' }),
    )

    expect((await grantReportAccess(ACCESS, await brevoDeps())).body).toEqual({ status: 'error', reason: 'invalid-email' })
  })

  test.each([
    ['no such report', { report: null, listId: 42 }, 404],
    ['gate off', { report: { ...OPEN_REPORT, gateEnabled: null }, listId: 42 }, 404],
    ['no gate list', { ...OPEN_GATE, listId: null }, 503],
  ] as [string, GateRecord, number][])('refused without calling Brevo: %s', async (_name, gate, status) => {
    stubFetch(() => new Response(null, { status: 201 }))

    expect(await grantReportAccess(ACCESS, await brevoDeps(gate))).toEqual({
      status,
      body: { status: 'error', reason: 'failed' },
    })
    expect(calls).toEqual([])
  })

  test('a failed Sanity read fails the unlock', async () => {
    const deps = { ...(await brevoDeps()), loadGate: async () => Promise.reject(new Error('down')) }

    expect((await grantReportAccess(ACCESS, deps)).status).toBe(502)
  })
})

describe('handleReportAccess', () => {
  const post = (body: unknown, { host = 'clearview.localhost:3000', origin }: { host?: string; origin?: string } = {}) =>
    new NextRequest(`http://${host}/api/report-access`, {
      method: 'POST',
      headers: { host, origin: origin ?? `http://${host}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })

  const answer = async (response: Response) => ({ status: response.status, body: await response.json() })

  test('a valid post on ClearView unlocks once Brevo took the contact', async () => {
    stubFetch((call) => (call.method === 'GET' ? json(404, {}) : new Response(null, { status: 201 })))

    const response = await handleReportAccess(post(VALID), await brevoDeps())

    expect(await answer(response)).toEqual({ status: 200, body: { status: 'success' } })
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(calls).toHaveLength(3)
  })

  test('another publication has no reports', async () => {
    stubFetch(() => new Response(null, { status: 201 }))

    expect((await handleReportAccess(post(VALID, { host: 'wealthbriefing.localhost:3000' }), await brevoDeps())).status).toBe(404)
    expect(calls).toEqual([])
  })

  test('a cross-site post is refused', async () => {
    stubFetch(() => new Response(null, { status: 201 }))

    expect((await handleReportAccess(post(VALID, { origin: 'https://evil.example' }), await brevoDeps())).status).toBe(403)
    expect(calls).toEqual([])
  })

  test('a filled honeypot answers success and sends nothing', async () => {
    stubFetch(() => new Response(null, { status: 201 }))

    expect(await answer(await handleReportAccess(post({ ...VALID, company_website: 'x' }), await brevoDeps()))).toEqual({
      status: 200,
      body: { status: 'success' },
    })
    expect(calls).toEqual([])
  })

  test('invalid fields are named', async () => {
    stubFetch(() => new Response(null, { status: 201 }))

    expect(await answer(await handleReportAccess(post({ ...VALID, email: 'nope', consent: false }), await brevoDeps()))).toEqual({
      status: 400,
      body: { status: 'error', reason: 'invalid', fields: ['email', 'consent'] },
    })
    expect(calls).toEqual([])
  })
})
