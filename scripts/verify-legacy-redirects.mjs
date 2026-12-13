#!/usr/bin/env node
/**
 * Checks every row of the legacy redirect map against a running site:
 *
 *   1. the legacy URL answers with the expected status (302 by default) and
 *      `Location` equal to the map's target exactly: an article target (archive
 *      page, or the post or ClearView resource of an article brought into the CMS) on its
 *      canonical brand's origin (the map's `brand` column), which may be
 *      another brand than the legacy URL's; any other target on the host
 *      requested;
 *   2. the target answers 200 with no further redirect, carries no `noindex`
 *      (meta robots, or `X-Robots-Tag` on a brand's live domain: every other
 *      host sends it by design), and its canonical equals the target on
 *      the brand's origin exactly (for an archive target, the `Location` itself).
 *
 * A target that differs from the legacy URL only by its trailing slash fails
 * as a slash bug.
 *
 * It proves the site honours the map. Whether the map points at the right
 * article is settled by the map's own build, not here.
 *
 *   pnpm redirects:verify -- [options]
 *
 *   --map <csv>        default ~/wb-archive-data/redirects/redirects.csv
 *   --site <mode>      `local` ({brand}.localhost:3000, the default), `local:<port>`,
 *                      `live` (each brand's primary host from src/brands.ts, `www` for the
 *                      three publications, whatever host the baseline URL names), or a list
 *                      such as `wealthbriefing.com=https://wb.example.app,...`; ClearView
 *                      Publishing (resource targets) is `clearview.localhost:<port>` locally,
 *                      its primary host live, and in a list `clearviewpublishing.com=...`
 *   --env <name>       the site's NEXT_PUBLIC_SITE_ENV, which sets the brand origins in
 *                      `Location` and canonicals (brandOrigin in src/brands.ts): `production`
 *                      (primary hosts, the map's own targets), `staging` (staging hosts) or
 *                      `development` ({brand}.localhost:3000 whatever the port under test).
 *                      Default: production for `live`, development for `local`, staging for a list.
 *   --status <code>    expected redirect status, default 302
 *   --sample <n>       check n random rows instead of all of them
 *   --redirects-only   skip step 2
 *   --preview          ignore `X-Robots-Tag`, which Vercel sets to noindex on every
 *                      preview deployment; the page's own meta robots is still checked
 *   --concurrency <n>  requests in flight, default 8
 *   --out <csv>        failures, default ~/wb-archive-data/redirects/verify-failures.csv
 *
 * A target on a brand origin is fetched on the site under test for that brand.
 * A Vercel preview serves every domain on one host, so each request also sends
 * the `brand` cookie for the brand it is meant for; known hosts ignore it. A
 * protected preview needs `VERCEL_AUTOMATION_BYPASS_SECRET` in the environment.
 *
 * Exits 1 when any row fails.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { BRANDS, brandPath, EDITORIAL_BRAND_KEYS, isPrimaryHost } from '../src/brands.ts'

/** Legacy apex domain -> editorial brand key. */
const DOMAIN_BRAND = new Map(EDITORIAL_BRAND_KEYS.map((key) => [BRANDS[key].domain, key]))
const LEGACY_DOMAINS = [...DOMAIN_BRAND.keys()]
const PROGRESS_EVERY = 5000
const ATTEMPTS = 3

const argv = process.argv.slice(2)
const { values } = parseArgs({
  args: argv[0] === '--' ? argv.slice(1) : argv,
  options: {
    map: { type: 'string', default: path.join(homedir(), 'wb-archive-data/redirects/redirects.csv') },
    site: { type: 'string', default: 'local' },
    env: { type: 'string' },
    status: { type: 'string', default: '302' },
    sample: { type: 'string' },
    'redirects-only': { type: 'boolean', default: false },
    preview: { type: 'boolean', default: false },
    concurrency: { type: 'string', default: '8' },
    out: { type: 'string', default: path.join(homedir(), 'wb-archive-data/redirects/verify-failures.csv') },
  },
})

const expectedStatus = Number(values.status)
const concurrency = Number(values.concurrency)

/** Legacy domain -> origin of the site under test. */
function siteOrigins(mode) {
  if (mode === 'live') {
    return new Map(LEGACY_DOMAINS.map((domain) => [domain, `https://${BRANDS[DOMAIN_BRAND.get(domain)].host}`]))
  }

  if (mode === 'local' || mode.startsWith('local:')) {
    const port = mode.split(':')[1] ?? '3000'

    return new Map(LEGACY_DOMAINS.map((domain) => [domain, `http://${DOMAIN_BRAND.get(domain)}.localhost:${port}`]))
  }

  const origins = new Map(
    mode.split(',').map((pair) => {
      const [domain, origin] = pair.split('=')

      return [domain.trim(), origin.trim().replace(/\/+$/, '')]
    }),
  )

  for (const domain of LEGACY_DOMAINS) {
    if (!origins.has(domain)) {
      throw new Error(`--site has no origin for ${domain}`)
    }
  }

  return origins
}

const origins = siteOrigins(values.site)

/** Origin of the site under test for a brand's pages: ClearView Publishing serves only moved articles' resources. */
function brandSiteOrigin(key) {
  const listed = origins.get(BRANDS[key].domain)

  if (listed || key !== 'clearview') {
    return listed
  }

  if (values.site === 'live') {
    return `https://${BRANDS[key].host}`
  }

  if (values.site === 'local' || values.site.startsWith('local:')) {
    return `http://${key}.localhost:${values.site.split(':')[1] ?? '3000'}`
  }

  return undefined
}
const siteEnv =
  values.env ?? (values.site === 'live' ? 'production' : values.site.startsWith('local') ? 'development' : 'staging')

if (!['production', 'staging', 'development'].includes(siteEnv)) {
  throw new Error(`--env ${siteEnv}: expected production, staging or development`)
}

/** brandOrigin from src/brands.ts for the site's environment. */
function brandOrigin(key) {
  if (siteEnv === 'production') {
    return `https://${BRANDS[key].host}`
  }

  if (siteEnv === 'staging') {
    return `https://${BRANDS[key].stagingHost}`
  }

  return `${process.env.NEXT_PUBLIC_DEV_HTTPS === 'true' ? 'https' : 'http'}://${key}.localhost:3000`
}

function csvCells(line) {
  const result = []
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

const csvCell = (value) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value)

const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET

function requestHeaders(brand) {
  const headers = { cookie: `brand=${brand}` }

  if (bypassSecret) {
    headers['x-vercel-protection-bypass'] = bypassSecret
  }

  return headers
}

async function request(url, brand) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { redirect: 'manual', headers: requestHeaders(brand) })
      const body = response.status === 200 ? await response.text() : (await response.arrayBuffer(), '')

      return { status: response.status, headers: response.headers, body }
    } catch (error) {
      if (attempt >= ATTEMPTS) {
        return { error: error.cause?.code ?? error.message }
      }
    }
  }
}

async function pool(items, limit, task) {
  let next = 0

  async function worker() {
    while (next < items.length) {
      await task(items[next++])
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}

const lines = (await readFile(values.map, 'utf8')).split('\n').filter(Boolean)
const column = Object.fromEntries(csvCells(lines[0]).map((name, index) => [name, index]))
let rows = lines.slice(1).map((line) => {
  const cells = csvCells(line)

  return {
    legacy: cells[column.legacy_url],
    domain: cells[column.domain],
    target: cells[column.target_url],
    // An older map has no brand column: every target on the legacy URL's own brand.
    brand: 'brand' in column ? cells[column.brand] : DOMAIN_BRAND.get(cells[column.domain]),
  }
})

if (values.sample) {
  // Partial Fisher-Yates: the first n rows become a uniform sample.
  const n = Math.min(Number(values.sample), rows.length)

  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(Math.random() * (rows.length - i))
    ;[rows[i], rows[j]] = [rows[j], rows[i]]
  }

  rows = rows.slice(0, n)
}

/** Step 2, once per distinct target URL. Resolves to null when the page passes, else the reason. */
const targetChecks = new Map()

function checkTarget(url, brand, canonicalUrl) {
  if (!targetChecks.has(url)) {
    targetChecks.set(url, checkTargetOnce(url, brand, canonicalUrl))
  }

  return targetChecks.get(url)
}

async function checkTargetOnce(url, brand, canonicalUrl) {
  const response = await request(url, brand)

  if (response.error) {
    return `target: ${response.error}`
  }

  if (response.status !== 200) {
    return `target: status ${response.status}${response.headers.get('location') ? ` -> ${response.headers.get('location')}` : ''}`
  }

  // Every host but a brand's live domain sends `X-Robots-Tag: noindex` by design (next.config.ts): there only the
  // page's own meta robots counts.
  const robotsHeader = values.preview || !isPrimaryHost(new URL(url).host) ? '' : (response.headers.get('x-robots-tag') ?? '')
  const robotsMeta = response.body.match(/<meta[^>]+name="robots"[^>]*>/i)?.[0] ?? ''

  if (/noindex/i.test(robotsHeader) || /noindex/i.test(robotsMeta)) {
    return 'target: noindex'
  }

  const canonical = response.body.match(/<link[^>]+rel="canonical"[^>]*href="([^"]+)"/i)?.[1]?.replace(/&(amp|#x27|#39|quot);/g, (_, name) => ({ amp: '&', '#x27': "'", '#39': "'", quot: '"' })[name])

  if (!canonical) {
    return 'target: no canonical'
  }

  if (canonical !== canonicalUrl) {
    return `target: canonical ${canonical}`
  }

  return null
}

async function checkRow(row) {
  const legacy = new URL(row.legacy)
  const target = new URL(row.target)
  const own = DOMAIN_BRAND.get(row.domain)
  const brand = row.brand

  if (!BRANDS[brand]?.host || ![BRANDS[brand].host, BRANDS[brand].domain].includes(target.hostname)) {
    return `map: target off its brand ${brand}`
  }

  // An article's archive page, or the post or ClearView resource it became (data/archive-moved-to-cms.json): on its
  // canonical brand.
  const archive = /^\/(?:archive|posts|resource)\//.test(target.pathname)

  if (!archive && brand !== own) {
    return `map: non-article target on another brand ${brand}`
  }

  if (brand === 'clearview' && !target.pathname.startsWith('/resource/')) {
    return 'map: ClearView target that is not a resource'
  }

  // A new address that is the legacy one with only its trailing slash changed is a slash bug, not a redirect.
  if (target.pathname !== legacy.pathname && target.pathname.replace(/\/+$/, '') === legacy.pathname.replace(/\/+$/, '')) {
    return 'map: target differs from the legacy URL only by the trailing slash'
  }

  // In the brand's form (brandPath in src/brands.ts): a ClearView resource target already ends in `/` in the map;
  // brandPath leaves it as it is and adds the slash to one that lacks it.
  const path = brandPath(brand, `${target.pathname}${target.search}`)
  // The page's canonical names the brand's origin for this environment; in production, the map's target itself.
  const canonicalUrl = `${brandOrigin(brand)}${path}`
  // An article target leaves for its canonical brand's origin; any other stays on the host requested.
  const expectedLocation = archive ? canonicalUrl : `${origins.get(row.domain)}${path}`

  if (siteEnv === 'production' && archive && canonicalUrl !== `${target.origin}${path}`) {
    return `map: target not on its brand's primary host`
  }

  const response = await request(`${origins.get(row.domain)}${legacy.pathname}${legacy.search}`, own)

  if (response.error) {
    return `legacy: ${response.error}`
  }

  if (response.status !== expectedStatus) {
    return `legacy: status ${response.status}, expected ${expectedStatus}`
  }

  // A target on the requested host comes as a relative Location.
  const header = response.headers.get('location')
  const location = header && new URL(header, `${origins.get(row.domain)}${legacy.pathname}`).toString()

  if (location !== expectedLocation) {
    return `legacy: location ${location}`
  }

  // Fetched on the site under test for the target's brand, which is the Location itself on `live`.
  if (values['redirects-only']) {
    return null
  }

  const targetOrigin = brandSiteOrigin(brand)

  return targetOrigin ? checkTarget(`${targetOrigin}${path}`, brand, canonicalUrl) : `target: --site has no origin for ${BRANDS[brand].domain}`
}

const started = Date.now()
const failures = []
let done = 0

console.log(`checking ${rows.length} rows against ${values.site}${values['redirects-only'] ? ', redirects only' : ''}`)

await pool(rows, concurrency, async (row) => {
  const reason = await checkRow(row)

  if (reason) {
    failures.push({ ...row, reason })
  }

  if (++done % PROGRESS_EVERY === 0) {
    console.log(`  ${done}/${rows.length}, ${failures.length} failed, ${((Date.now() - started) / 1000).toFixed(0)}s`)
  }
})

const byReason = {}

for (const failure of failures) {
  const kind = failure.reason.split(' ').slice(0, 2).join(' ')
  byReason[kind] = (byReason[kind] ?? 0) + 1
}

await writeFile(
  values.out,
  ['legacy_url,domain,target_url,reason', ...failures.map((f) => [f.legacy, f.domain, f.target, f.reason].map(csvCell).join(','))].join('\n') + '\n',
)

console.log(`done in ${((Date.now() - started) / 1000).toFixed(0)}s: ${rows.length - failures.length} passed, ${failures.length} failed`)

if (failures.length > 0) {
  console.log(byReason)
  console.log(`failures: ${values.out}`)
  process.exitCode = 1
}
