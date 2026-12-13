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
 *      `noindex` (`X-Robots-Tag` counts only on a brand's live domain: every
 *      other host sends it by design, next.config.ts).
 *
 * It proves the site follows the tables. Whether a table entry is the right
 * destination is decided in legacy-routes.ts, not here.
 *
 * Every clearviewpublishing.com URL of the baseline (its WordPress addresses,
 * all ending in `/`) is checked as well: it answers 200 itself or with one 301
 * to a page that answers 200, with no `noindex` and a canonical equal to that
 * final address (for the alias listings in CLEARVIEW_ALIAS_CANONICALS, the
 * main listing's). A final address that differs from the legacy one only by its
 * trailing slash is an error: ClearView keeps the WordPress form (brandPath in
 * src/brands.ts).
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
 *   --domain <name>    check only that domain's rows, e.g. clearviewpublishing.com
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

import { brandOrigin, isPrimaryHost, resolveBrandFromHost, type BrandKey, type EditorialBrandKey } from '@/brands'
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
    domain: { type: 'string' },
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

  const robotsHeader = values.preview || !isPrimaryHost(new URL(url).host) ? '' : (response.headers.get('x-robots-tag') ?? '')
  const robotsMeta = response.body.match(/<meta[^>]+name="robots"[^>]*>/i)?.[0] ?? ''

  if (/noindex/i.test(robotsHeader) || /noindex/i.test(robotsMeta)) {
    return { fail: 'target: noindex' }
  }

  return {}
}

async function checkRow(row: { url: string; domain: string }): Promise<Result & { expected: string }> {
  const legacy = new URL(row.url)
  const origin = origins.get(row.domain)!
  const resolved = resolveLegacyPage(legacy.pathname, legacy.searchParams, DOMAINS[row.domain])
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

/**
 * ClearView listings served under a second legacy path whose canonical is the main listing by design (the sitemap
 * leaves them out): briefings and webinars show the Events tab of summits, bare /resource the Research tab.
 */
const CLEARVIEW_ALIAS_CANONICALS: Record<string, string> = {
  '/events-category/briefings/': '/events-category/summits/',
  '/events-category/webinar/': '/events-category/summits/',
  '/resource/': '/resource-categories/research/',
}

/** A path with its percent-escapes in one case (`%e2` and `%E2` are the same address). */
const escapesUpper = (path: string) => path.replace(/%[0-9a-f]{2}/gi, (escape) => escape.toUpperCase())

/** Whether two paths are the same but for trailing slashes, and not equal. */
const differsOnlyBySlash = (a: string, b: string) => a !== b && a.replace(/\/+$/, '') === b.replace(/\/+$/, '')

/** The site under test's origin for a brand origin's URL (a cross-brand CMS redirect names brandOrigin). */
function siteUrl(url: URL): string {
  const brand: BrandKey | null = resolveBrandFromHost(url.host)
  const domain = brand && Object.keys(DOMAINS).find((key) => DOMAINS[key] === brand)
  const brandSite = brand && url.origin === brandOrigin(brand) && domain ? origins.get(domain) : null

  return brandSite ? `${brandSite}${url.pathname}${url.search}` : url.toString()
}

/**
 * A clearviewpublishing.com baseline URL: 200 itself, or one 301 to a page that answers 200; the final page carries no
 * `noindex`, its canonical is its own address, and that address is not the legacy one with the slash taken off.
 */
async function checkClearviewRow(row: { url: string; domain: string }): Promise<Result & { expected: string }> {
  const legacy = new URL(row.url)
  const origin = origins.get(row.domain)!
  const legacyUrl = `${origin}${legacy.pathname}${legacy.search}`
  const first = await request(legacyUrl, row.domain)
  let final = new URL(legacyUrl)
  let page = first

  if (first.status !== 200) {
    const header = first.headers.get('location')

    if (first.status !== 301 || !header) {
      return { expected: '', fail: `legacy: status ${first.status}${header ? ` -> ${header}` : ''}` }
    }

    final = new URL(siteUrl(new URL(header, legacyUrl)))
    page = await request(final.toString(), row.domain)

    if (page.status !== 200) {
      const next = page.headers.get('location')

      return { expected: final.toString(), fail: `target: status ${page.status}${next ? ` -> ${next}` : ''}` }
    }
  }

  const expected = final.toString()

  if (differsOnlyBySlash(legacy.pathname, final.pathname)) {
    return { expected, fail: 'slash: final address differs from the legacy one only by the trailing slash' }
  }

  const robotsHeader = values.preview || !isPrimaryHost(final.host) ? '' : (page.headers.get('x-robots-tag') ?? '')
  const robotsMeta = page.body.match(/<meta[^>]+name="robots"[^>]*>/i)?.[0] ?? ''

  if (/noindex/i.test(robotsHeader) || /noindex/i.test(robotsMeta)) {
    return { expected, fail: 'target: noindex' }
  }

  const tag = page.body.match(/<link[^>]+rel="canonical"[^>]*>/i)?.[0]
  const href = tag?.match(/href="([^"]*)"/i)?.[1]?.replaceAll('&amp;', '&')

  if (!href) {
    return { expected, fail: 'target: no canonical' }
  }

  // The canonical names brandOrigin for the site's environment; the path and query must be the final address's.
  const canonical = new URL(href)
  const brand = resolveBrandFromHost(final.host) ?? DOMAINS[row.domain]
  const path = escapesUpper(final.pathname)
  const expectedPath = CLEARVIEW_ALIAS_CANONICALS[path] ?? path
  const own =
    canonical.origin === brandOrigin(brand) && escapesUpper(canonical.pathname) === expectedPath && canonical.search === final.search

  return own ? { expected } : { expected, fail: `target: canonical ${href}` }
}

const lines = (await readFile(values.baseline, 'utf8')).split('\n').filter(Boolean)
const column = Object.fromEntries(csvCells(lines[0]).map((name, index) => [name, index]))
const rows = lines
  .slice(1)
  .map(csvCells)
  .map((cells) => ({ url: cells[column.url], domain: cells[column.domain], family: cells[column.family] }))
  .filter((row) => DOMAINS[row.domain] === 'clearview' || (FAMILIES.has(row.family) && DOMAINS[row.domain]))
  .filter((row) => !values.domain || row.domain === values.domain)

console.log(`checking ${rows.length} legacy page rows against ${values.site}${values['php-suffix'] ? `, .php paths with ${LEGACY_PHP_SUFFIX}` : ''}`)

const failures: string[][] = []
const byReason: Record<string, number> = {}

// Sequential: a few hundred rows, and the dev server renders each target on first hit.
for (const row of rows) {
  const check = DOMAINS[row.domain] === 'clearview' ? checkClearviewRow : checkRow
  const result: Result & { expected: string } = await check(row).catch((error: Error) => ({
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
