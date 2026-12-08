#!/usr/bin/env bun
/**
 * Checks the legacy non-article URLs of the redirect baseline (home page,
 * section listings, static pages, register, subscribe, WealthTalk on the three
 * editorial domains) against a running site:
 *
 *   1. the legacy URL answers with the expected status (302 by default) and
 *      `Location` equal to the target from src/lib/legacy-routes.ts, the same
 *      tables the site redirects with; a bare `/` must answer 200 itself;
 *   2. the target answers 200 with no further redirect and carries no
 *      `noindex`.
 *
 * It proves the site follows the tables. Whether a table entry is the right
 * destination is decided in legacy-routes.ts, not here.
 *
 *   bun scripts/verify-legacy-pages.ts [options]
 *
 *   --baseline <csv>   default baseline.csv at the repo root
 *   --site <mode>      `local` ({brand}.localhost:3000, the default), `local:<port>`,
 *                      or a list such as `wealthbriefing.com=https://wb.example.app,...,clearviewpublishing.com=...`
 *   --status <code>    expected redirect status, default 302
 *   --preview          ignore `X-Robots-Tag`, which Vercel sets to noindex on every preview deployment
 *   --php-suffix       request a path ending in `.php` with LEGACY_PHP_SUFFIX appended, the form the
 *                      Cloudflare rewrite hands to Vercel
 *   --out <csv>        failures, default verify-legacy-pages.csv in the working directory
 *
 * A ClearView target is absolute (brandOrigin('clearview'), from NEXT_PUBLIC_SITE_ENV
 * as bun loads it from .env.local); its page is fetched on the ClearView origin of --site.
 *
 * Exits 1 when any row fails.
 */
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import { brandOrigin, type EditorialBrandKey } from '@/brands'
import { LEGACY_PHP_SUFFIX } from '@/lib/legacy-redirects'
import { resolveLegacyPage } from '@/lib/legacy-routes'

const DOMAINS: Record<string, EditorialBrandKey | 'clearview'> = {
  'wealthbriefing.com': 'wealthbriefing',
  'wealthbriefingasia.com': 'wealthbriefingasia',
  'familywealthreport.com': 'familywealthreport',
  'clearviewpublishing.com': 'clearview',
}
const FAMILIES = new Set(['homepage', 'section_listing', 'static_page', 'register', 'subscribe', 'wealthtalk'])

const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: {
    baseline: { type: 'string', default: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'baseline.csv') },
    site: { type: 'string', default: 'local' },
    status: { type: 'string', default: '302' },
    preview: { type: 'boolean', default: false },
    'php-suffix': { type: 'boolean', default: false },
    out: { type: 'string', default: 'verify-legacy-pages.csv' },
  },
})

const expectedStatus = Number(values.status)

function siteOrigins(mode: string): Map<string, string> {
  if (mode === 'local' || mode.startsWith('local:')) {
    const port = mode.split(':')[1] ?? '3000'

    return new Map(Object.entries(DOMAINS).map(([domain, key]) => [domain, `http://${key}.localhost:${port}`]))
  }

  const origins = new Map(
    mode.split(',').map((pair) => {
      const [domain, origin] = pair.split('=')

      return [domain.trim(), origin.trim().replace(/\/+$/, '')] as [string, string]
    }),
  )

  for (const domain of Object.keys(DOMAINS)) {
    if (!origins.has(domain)) {
      throw new Error(`--site has no origin for ${domain}`)
    }
  }

  return origins
}

const origins = siteOrigins(values.site)

function csvCells(line: string): string[] {
  const result: string[] = []
  let cell = ''
  let quoted = false

  for (let i = 0; i < line.length; i++) {
    const c = line[i]

    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') {
        quoted = false
      } else {
        cell += c
      }
    } else if (c === '"') {
      quoted = true
    } else if (c === ',') {
      result.push(cell)
      cell = ''
    } else {
      cell += c
    }
  }

  result.push(cell)

  return result
}

const csvCell = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value)

function requestHeaders(domain: string): Record<string, string> {
  // Unknown hosts (a preview) resolve the brand from this cookie; known hosts ignore it.
  const headers: Record<string, string> = { cookie: `brand=${DOMAINS[domain]}` }

  if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) {
    headers['x-vercel-protection-bypass'] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET
  }

  return headers
}

async function request(url: string, domain: string) {
  const response = await fetch(url, { redirect: 'manual', headers: requestHeaders(domain) })
  const body = response.status === 200 ? await response.text() : (await response.arrayBuffer(), '')

  return { status: response.status, headers: response.headers, body }
}

type Result = { fail?: string }

/** Step 2: the target page. */
async function checkTarget(url: string, domain: string): Promise<Result> {
  const response = await request(url, domain)

  if (response.status !== 200) {
    return { fail: `target: status ${response.status}${response.headers.get('location') ? ` -> ${response.headers.get('location')}` : ''}` }
  }

  const robotsHeader = values.preview ? '' : (response.headers.get('x-robots-tag') ?? '')
  const robotsMeta = response.body.match(/<meta[^>]+name="robots"[^>]*>/i)?.[0] ?? ''

  if (/noindex/i.test(robotsHeader) || /noindex/i.test(robotsMeta)) {
    return { fail: 'target: noindex' }
  }

  return {}
}

async function checkRow(row: { url: string; domain: string }): Promise<Result & { expected: string }> {
  const legacy = new URL(row.url)
  const origin = origins.get(row.domain)!
  const resolved = resolveLegacyPage(legacy.pathname, legacy.searchParams)
  const requestPath =
    values['php-suffix'] && legacy.pathname.endsWith('.php') ? `${legacy.pathname}${LEGACY_PHP_SUFFIX}` : legacy.pathname
  const legacyUrl = `${origin}${requestPath}${legacy.search}`

  if (!resolved) {
    // Only the bare home page has no redirect: it is the new home page itself.
    return legacy.pathname === '/'
      ? { expected: legacyUrl, ...(await checkTarget(legacyUrl, row.domain)) }
      : { expected: '', fail: 'no mapping' }
  }

  const expected = new URL(resolved.path, origin).toString()
  const response = await request(legacyUrl, row.domain)

  if (response.status !== expectedStatus) {
    return { expected, fail: `legacy: status ${response.status}, expected ${expectedStatus}` }
  }

  // A target on the requested host comes as a relative Location.
  const header = response.headers.get('location')
  const location = header && new URL(header, legacyUrl).toString()

  if (location !== expected) {
    return { expected, fail: `legacy: location ${location}` }
  }

  // A ClearView target names brandOrigin('clearview'); its page is fetched on the site under test.
  const clearview = brandOrigin('clearview')
  const targetUrl = expected.startsWith(`${clearview}/`)
    ? `${origins.get('clearviewpublishing.com')}${expected.slice(clearview.length)}`
    : expected

  return { expected, ...(await checkTarget(targetUrl, row.domain)) }
}

const lines = (await readFile(values.baseline, 'utf8')).split('\n').filter(Boolean)
const column = Object.fromEntries(csvCells(lines[0]).map((name, index) => [name, index]))
const rows = lines
  .slice(1)
  .map(csvCells)
  .map((cells) => ({ url: cells[column.url], domain: cells[column.domain], family: cells[column.family] }))
  .filter((row) => FAMILIES.has(row.family) && DOMAINS[row.domain] && DOMAINS[row.domain] !== 'clearview')

console.log(`checking ${rows.length} legacy page rows against ${values.site}${values['php-suffix'] ? `, .php paths with ${LEGACY_PHP_SUFFIX}` : ''}`)

const failures: string[][] = []
const byReason: Record<string, number> = {}

// Sequential: a few hundred rows, and the dev server renders each target on first hit.
for (const row of rows) {
  const result: Result & { expected: string } = await checkRow(row).catch((error: Error) => ({
    expected: '',
    fail: `error: ${error.message}`,
  }))

  if (result.fail) {
    failures.push([row.url, row.domain, result.expected, result.fail])
    const kind = result.fail.split(' ').slice(0, 2).join(' ')
    byReason[kind] = (byReason[kind] ?? 0) + 1
  }
}

await writeFile(
  values.out,
  ['legacy_url,domain,expected,reason', ...failures.map((cells) => cells.map(csvCell).join(','))].join('\n') + '\n',
)

console.log(`${rows.length - failures.length} passed, ${failures.length} failed: ${values.out}`)

if (failures.length > 0) {
  console.log(byReason)
  process.exitCode = 1
}
