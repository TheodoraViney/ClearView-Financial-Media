#!/usr/bin/env bun
/**
 * Offline parity proof for the legacy redirects: the site's handler (`src/app/sites/[brand]/legacy-article/route.ts`,
 * reached as the proxy reaches it) and the Cloudflare Worker (`infra/legacy-redirects-worker`) must give the same
 * answer for every legacy URL. Nothing is fetched: the handler reads `data/`, the Worker reads the assets built from
 * `data/` (`pnpm --filter @wb/legacy-redirects-worker build:assets`).
 *
 *   pnpm redirects:parity -- record --out <file> [inputs]   write what the handler of THIS checkout answers
 *   pnpm redirects:parity -- check [--oracle <file>] [inputs]
 *
 * `record` is run in a checkout of the commit to compare against (copy this script there), `check` in the working
 * tree. With `--oracle`, `check` reads the inputs from that file and compares three things per URL: the recorded
 * answer, the handler of this checkout and the Worker. Without it, the handler of this checkout is the reference.
 *
 * Inputs, each URL for the brand of its host:
 *
 *   baseline.csv           every legacy URL of the baseline (`--baseline <csv>`, default the repo root's)
 *   the map's own keys     every key of `data/legacy-redirects/`, as a URL
 *   --map-csv <csv>        the legacy redirect map's source CSV (`legacy_url` column), kept outside git
 *   --extra <tsv>          more URLs, one `brand<TAB>path and query` per line; may be repeated
 *   print views            `printarticle.php?id=N` for every N up to the newest archived article and a little past
 *   synthetic              each family in the spellings links and crawlers use (marker, `/html/`, slashes, case,
 *                          encoded and garbled ids, probes), on all four brands
 *
 * A path ending in `.php` is also asked with the marker Cloudflare appends (LEGACY_PHP_SUFFIX).
 *
 * What is compared. For a URL the proxy sends to the handler (its matcher and its legacy branch): status, `Location`
 * and `Cache-Control`. The Worker must answer a redirect with exactly those three, and must pass everything else to
 * the origin: a miss, a URL the proxy does not send to the handler, a host other than the three editorial primary
 * hosts, a method other than GET and HEAD.
 *
 * Exits 1 on any difference.
 */
import { createReadStream, createWriteStream, existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import * as pageStaticInfo from 'next/dist/build/analysis/get-page-static-info'

import { BRAND_KEYS, BRANDS, isBrandKey, isEditorialBrandKey, resolveBrandFromHost, type BrandKey } from '../src/brands'
import { isLegacyArticlePath, LEGACY_PHP_SUFFIX, LEGACY_URL_HEADER } from '../src/lib/legacy-redirects'
import { isLegacyPagePath } from '../src/lib/legacy-routes'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

process.chdir(ROOT)
// The handler builds absolute targets on the production origins, as the live site does.
process.env.NEXT_PUBLIC_SITE_ENV = 'production'

const { values: options, positionals } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  allowPositionals: true,
  options: {
    out: { type: 'string' },
    oracle: { type: 'string' },
    baseline: { type: 'string', default: path.join(ROOT, 'baseline.csv') },
    'map-csv': { type: 'string' },
    extra: { type: 'string', multiple: true },
    status: { type: 'string' },
    'max-diffs': { type: 'string', default: '50' },
  },
})

const mode = positionals[0]

if (mode !== 'record' && mode !== 'check') {
  console.error('usage: legacy-redirects-parity.ts record --out <file> | check [--oracle <file>]')
  process.exit(2)
}

if (options.status) {
  process.env.LEGACY_REDIRECT_STATUS = options.status
}

/** What the origin answers: status 0 for a URL the proxy does not send to the handler. */
type Answer = { status: number; location: string | null; cacheControl: string | null }

type Input = { brand: BrandKey; url: string }

// ---------------------------------------------------------------------------------------------------------------
// The origin: the proxy's matcher and legacy branch, then the handler.

/** The proxy's matcher, read from its source (importing the proxy would load the whole app) and compiled by Next. */
function proxyMatchers(): RegExp[] {
  const source = readFileSync(path.join(ROOT, 'src/proxy.ts'), 'utf8')
  const literal = /matcher:\s*(\[[\s\S]*?\n {2}\])/.exec(source)

  if (!literal) {
    throw new Error('src/proxy.ts: matcher not found')
  }

  const matcher = new Function(`return ${literal[1]}`)() as string[]
  // Next's own compiler of a matcher list, not in its public types.
  const { getMiddlewareMatchers } = pageStaticInfo as unknown as {
    getMiddlewareMatchers(matcher: string[], config: { basePath: string }): { regexp: string }[]
  }

  return getMiddlewareMatchers(matcher, { basePath: '' }).map(({ regexp }) => new RegExp(regexp))
}

const MATCHERS = proxyMatchers()

/** Whether the proxy runs for the path and sends it to the legacy redirect handler (src/proxy.ts). */
function reachesHandler(brand: BrandKey, pathname: string): boolean {
  return (
    MATCHERS.some((matcher) => matcher.test(pathname)) &&
    ((isEditorialBrandKey(brand) && isLegacyArticlePath(pathname)) || isLegacyPagePath(pathname, brand))
  )
}

// The handler's Page not found fetches the brand's own page: offline, it falls back to its plain page. Its logs of
// misses and of that failed fetch are dropped.
globalThis.fetch = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch
console.warn = () => {}
console.error = () => {}

type Handler = (request: Request, context: { params: Promise<{ brand: string }> }) => Promise<Response>

const { GET } = (await import(path.join(ROOT, 'src/app/sites/[brand]/legacy-article/route.ts'))) as { GET: Handler }

const UNROUTED: Answer = { status: 0, location: null, cacheControl: null }

async function origin({ brand, url }: Input): Promise<Answer> {
  // Not `new URL(url, base)`: a path starting `//` would be read as a host.
  const parsed = new URL(`https://origin.invalid${url}`)

  if (!reachesHandler(brand, parsed.pathname)) {
    return UNROUTED
  }

  const response = await GET(
    new Request(`https://origin.invalid/sites/${brand}/legacy-article`, {
      headers: { [LEGACY_URL_HEADER]: `${parsed.pathname}${parsed.search}` },
    }),
    { params: Promise.resolve({ brand }) },
  )

  return {
    status: response.status,
    location: response.headers.get('location'),
    cacheControl: response.headers.get('cache-control'),
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Inputs.

const counts = new Map<string, { rows: number; added: number }>()
const seen = new Set<string>()
const inputs: (Input & { source: string })[] = []

/** `raw` is a path and query as a client sends it; it is read as a URL, so it reaches both sides as a request would. */
function add(source: string, brand: BrandKey, raw: string): void {
  const count = counts.get(source) ?? { rows: 0, added: 0 }
  counts.set(source, count)
  count.rows++

  let parsed: URL

  try {
    parsed = new URL(`https://origin.invalid${raw.startsWith('/') ? raw : `/${raw}`}`)
  } catch {
    return
  }

  const forms = [`${parsed.pathname}${parsed.search}`]

  if (parsed.pathname.endsWith('.php')) {
    forms.push(`${parsed.pathname}${LEGACY_PHP_SUFFIX}${parsed.search}`)
  }

  for (const url of forms) {
    const key = `${brand}\t${url}`

    if (!seen.has(key)) {
      seen.add(key)
      inputs.push({ brand, url, source })
      count.added++
    }
  }
}

/** The first column of a CSV row, quoted or not. */
function firstColumn(line: string): string {
  if (!line.startsWith('"')) {
    const comma = line.indexOf(',')

    return comma === -1 ? line : line.slice(0, comma)
  }

  const end = /"(?:,|$)/.exec(line.slice(1).replaceAll('""', '\u0000\u0000'))

  return line.slice(1, end ? end.index + 1 : undefined).replaceAll('""', '"')
}

function addUrlCsv(source: string, file: string): void {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/)

  for (const line of lines.slice(1)) {
    if (!line) {
      continue
    }

    let parsed: URL

    try {
      parsed = new URL(firstColumn(line))
    } catch {
      continue
    }

    const brand = resolveBrandFromHost(parsed.host)

    if (brand) {
      add(source, brand, `${parsed.pathname}${parsed.search}`)
    }
  }
}

/** A map key (decoded text, `?id=N` kept) as the path and query of a URL. */
function keyUrl(key: string): string {
  const id = /\?id=\d+$/.exec(key)
  const text = id ? key.slice(0, id.index) : key

  return text.split('/').map(encodeURIComponent).join('/') + (id ? id[0] : '')
}

function addMapKeys(): string[] {
  const dir = path.join(ROOT, 'data/legacy-redirects')
  const sample: string[] = []
  let n = 0

  for (const file of readdirSync(dir).sort()) {
    const shard = JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as Record<string, string>

    for (const key of Object.keys(shard)) {
      if (!key.startsWith('/')) {
        continue
      }

      const url = keyUrl(key)
      add('map keys', 'wealthbriefing', url)

      // Every 25th key also in the spellings the handler's fallbacks exist for.
      if (n++ % 25 === 0) {
        add('map keys, respelled', 'wealthbriefingasia', url.toUpperCase().replace(/%[0-9A-F]{2}/g, (hex) => hex.toLowerCase()).replace('.PHP', '.php').replace('/HTML/', '/html/'))
        add('map keys, respelled', 'familywealthreport', url.replaceAll('-', '--').replace(/^\/html\//, '/'))
        add('map keys, respelled', 'wealthbriefing', `${url.replace(/\?id=\d+$/, '')}/`)
        add('map keys, respelled', 'wealthbriefing', url.replace('?id=', '%3Fid='))
        add('map keys, respelled', 'wealthbriefing', url.replace('?id=', '%3Fid%3D'))
        add('map keys, respelled', 'wealthbriefing', url.replace(/-(?=[^-/]*$)/, '?-'))

        if (sample.length < 40) {
          sample.push(url)
        }
      }
    }
  }

  return sample
}

function addExtra(file: string): void {
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const tab = line.indexOf('\t')
    const brand = line.slice(0, tab)

    if (tab > 0 && isBrandKey(brand)) {
      add(`extra ${path.basename(file)}`, brand, line.slice(tab + 1))
    }
  }
}

function archiveIds(): { max: number; moved: number[] } {
  const index = JSON.parse(readFileSync(path.join(ROOT, 'data/archive-index.json'), 'utf8')) as { count: number; ids: string }
  const ids = Buffer.from(index.ids, 'base64')
  const moved = Object.keys(JSON.parse(readFileSync(path.join(ROOT, 'data/archive-moved-to-cms.json'), 'utf8')) as object).map(Number)

  return { max: Math.max(ids.readUInt32LE((index.count - 1) * 4), ...moved), moved }
}

function addPrintViews(max: number): void {
  for (let id = 0; id <= max + 200; id++) {
    add('print views by id', 'wealthbriefing', `/html/printarticle.php?id=${id}`)
  }
}

function addSynthetic(titles: string[], ids: number[]): void {
  const source = 'synthetic'
  const scripts = ['section', 'page', 'index', 'registernow', 'register', 'subscribe', 'wealthtalk', 'printarticle', 'sharearticle', 'search', 'login']
  const awards = ['hongkong2014.php', 'WB%20Europe%20Awards%202014%20Judges.php', 'wb europe awards 2014 judges.php', 'fwr2014.php', 'FWR2014.PHP', 'unknown.php', 'switzerland2014.php%00']
  const idQueries = (id: number | string) => [
    `?id=${id}`,
    `?id=${id}&page=2`,
    `?utm_source=x&id=${id}`,
    `?ID=${id}`,
    `?id=${id}'`,
    `?id=${id}%27`,
    `?id=${id}%20AND%201=1`,
    `?id=${id}' AND EXTRACTVALUE(1361,CONCAT(0x7e,1))-- -`,
    `?id=${id}%22+target%3D%22_blank%22`,
    `?id=${id}"+target="_blank"`,
    `?id=${id}%22%20rel=%22nofollow%22`,
    `?id=${id}%22+AND+%221%22=%221`,
    `?id=0${id}`,
    `?id=${id}abc`,
    `?id=%20${id}%20`,
    `?id%3D${id}%26utm_source%3Dchatgpt.com=`,
    `?id%3D${id}`,
    `%3Fid=${id}`,
    `%3Fid%3D${id}`,
    `%3fid%3d${id}`,
    `?-rest-of-title?id=${id}`,
    `?-rest-of-title&id=${id}`,
    `?-_dash_-Rothschild-=&-Co%2C-BNY-Mellon-WM-=`,
    `?-Trump-Might-Put-That-On-The-Menu=`,
  ]
  const queries = [
    '',
    '?',
    '?category=Awards',
    '?category=White+Papers',
    '?category=%20reports%20',
    '?menu=cat&category=Islamic+Banking',
    '?type=Event',
    '?type=equity%20research',
    '?type=unknown&category=awards',
    '?p=contact',
    '?p=PrivacyPolicy',
    '?p=TermsAndConditions',
    '?p=nothing',
    '?id=abc',
    '?id=',
    '?id=999999999',
    '?id=9999999999',
    '?id=-1',
    ...ids.flatMap(idQueries),
  ]

  for (const brand of BRAND_KEYS) {
    for (const prefix of ['', '/html', '/HTML', '/html/html', '//html', '/html/']) {
      for (const script of scripts) {
        for (const tail of ['', '/', '/_', '/_/', '//', '/x', '/_/x']) {
          for (const query of queries) {
            add(source, brand, `${prefix}/${script}.php${tail}${query}`)
          }
        }

        add(source, brand, `${prefix}/${script}.PHP`)
        add(source, brand, `${prefix}/${script[0].toUpperCase()}${script.slice(1)}.php?id=${ids[0]}`)
        add(source, brand, `${prefix}/${script}.phpx`)
        add(source, brand, `${prefix}/${script}.php.bak`)
      }

      const articleTails = ['', '/', '/_', '/_/', '//', '/Some-Title-Nobody-Wrote', '/Some-Title-Nobody-Wrote/', '/article.php/x', ...titles.map((title) => title.replace(/^\/(?:html\/)?article\.php/, ''))]

      for (const tail of articleTails) {
        const bare = tail.replace(/\?id=\d+$/, '')

        add(source, brand, `${prefix}/article.php${tail}`)
        add(source, brand, `${prefix}/article.php${bare}/`)
        add(source, brand, `${prefix}/article.php${bare}//`)
        add(source, brand, `${prefix}/article.php/${bare}`)
        add(source, brand, `${prefix}/article.php${bare.toLowerCase()}`)
        add(source, brand, `${prefix}/article.php${bare.toUpperCase()}`)
        add(source, brand, `${prefix}/article.php${bare.replaceAll('-', '%20')}`)
        add(source, brand, `${prefix}/article.php${bare.replaceAll('%', '%25')}`)
        add(source, brand, `${prefix}/article.php${bare}.rsc`)
        add(source, brand, `${prefix}/article.php${bare}%`)
        add(source, brand, `${prefix}/article.php${bare}%E0%A4%A`)

        for (const query of idQueries(ids[0]).concat(idQueries(ids[1]), ['?id=999999999', '?id=abc', '?page=2', '?utm_source=chatgpt.com'])) {
          add(source, brand, `${prefix}/article.php${bare}${query}`)
        }
      }

      add(source, brand, `${prefix}/Article.php/x`)
      add(source, brand, `${prefix}/article.phpx`)
      add(source, brand, `${prefix}/article.php5/x`)
    }

    for (const file of awards) {
      for (const tail of ['', '/', '/_', '/_/', '/x']) {
        add(source, brand, `/wealthawards/${file}${tail}`)
        add(source, brand, `/html/wealthawards/${file}${tail}`)
      }
    }

    for (const other of ['/', '/categories', '/archive/35064/x', '/posts/x', '/sites/wealthbriefing/legacy-article', '/legacy-article', '/robots.txt', '/html/', '/html/images/logo.gif', '/search?q=article.php']) {
      add(source, brand, other)
    }
  }
}

function buildInputs(): void {
  addUrlCsv('baseline.csv', options.baseline)

  const titles = addMapKeys()

  if (options['map-csv']) {
    addUrlCsv('map source CSV', options['map-csv'])
  }

  for (const file of options.extra ?? []) {
    addExtra(file)
  }

  const { max, moved } = archiveIds()

  addPrintViews(max)
  // An archived article, the newest one, one brought into the CMS as a resource and as a post if any, and no article.
  addSynthetic(titles, [35064, max, ...moved.slice(0, 2), max + 1000].slice(0, 5))
}

// ---------------------------------------------------------------------------------------------------------------
// The Worker.

type WorkerDecision =
  | { action: 'redirect'; status: number; headers: Record<string, string> }
  | { action: 'pass'; reason: string }

type Decide = (method: string, url: string, env: unknown) => Promise<WorkerDecision>

async function loadWorker(): Promise<(method: string, host: string, url: string) => Promise<WorkerDecision>> {
  const dir = path.join(ROOT, 'infra/legacy-redirects-worker')
  const assets = path.join(dir, 'assets')

  if (!existsSync(path.join(assets, 'legacy-redirects'))) {
    throw new Error('Worker assets are missing: run `pnpm --filter @wb/legacy-redirects-worker build:assets` first')
  }

  const { decide } = (await import(path.join(dir, 'src/index.ts'))) as { decide: Decide }
  // The assets binding, from the built assets on disk.
  const env = {
    LEGACY_REDIRECT_STATUS: process.env.LEGACY_REDIRECT_STATUS,
    ASSETS: {
      fetch: async (request: Request | string | URL) => {
        const file = path.join(assets, decodeURIComponent(new URL(request instanceof Request ? request.url : request).pathname))

        return existsSync(file) ? new Response(readFileSync(file)) : new Response('Not found', { status: 404 })
      },
    },
  }

  return (method, host, url) => decide(method, `https://${host}${url}`, env)
}

// ---------------------------------------------------------------------------------------------------------------

const maxDiffs = Number(options['max-diffs'])
const diffs: string[] = []

function differ(what: string, input: Input, expected: unknown, got: unknown): void {
  if (diffs.length < maxDiffs) {
    diffs.push(`${what}: ${input.brand} ${input.url}\n    expected ${JSON.stringify(expected)}\n    got      ${JSON.stringify(got)}`)
  } else if (diffs.length === maxDiffs) {
    diffs.push('…')
  }
}

const same = (a: Answer, b: Answer) => a.status === b.status && a.location === b.location && a.cacheControl === b.cacheControl

function printCounts(): void {
  console.log('inputs (rows read, unique URLs added, a `.php` path also with the marker):')

  for (const [source, { rows, added }] of counts) {
    console.log(`  ${source.padEnd(28)} ${String(rows).padStart(8)} ${String(added).padStart(8)}`)
  }

  console.log(`  ${'total'.padEnd(28)} ${''.padStart(8)} ${String(inputs.length).padStart(8)}`)
}

if (mode === 'record') {
  if (!options.out) {
    throw new Error('--out <file> is required')
  }

  buildInputs()
  printCounts()

  const out = createWriteStream(options.out)
  const statuses = new Map<number, number>()

  for (const input of inputs) {
    const answer = await origin(input)

    statuses.set(answer.status, (statuses.get(answer.status) ?? 0) + 1)

    if (!out.write(`${JSON.stringify([input.brand, input.url, answer.status, answer.location, answer.cacheControl, input.source])}\n`)) {
      await new Promise<void>((resolve) => {
        out.once('drain', () => resolve())
      })
    }
  }

  await new Promise<void>((resolve) => {
    out.end(() => resolve())
  })
  console.log('answers by status (0: the proxy does not send the URL to the handler):', Object.fromEntries([...statuses].sort()))
  console.log(`written ${options.out}`)
  process.exit(0)
}

// check
const worker = await loadWorker()
const totals = { urls: 0, handlerDiffs: 0, workerDiffs: 0, redirects: 0, passes: 0, otherHosts: 0, otherMethods: 0 }
const statuses = new Map<number, number>()

async function check(input: Input, recorded: Answer | null): Promise<void> {
  const here = await origin(input)
  const expected = recorded ?? here

  totals.urls++
  statuses.set(expected.status, (statuses.get(expected.status) ?? 0) + 1)

  // (a) The handler of this checkout against the recorded answer.
  if (!same(expected, here)) {
    totals.handlerDiffs++
    differ('handler', input, expected, here)
  }

  // (b) The Worker on the brand's primary host: a redirect is answered with the same three values, the rest passed.
  const host = BRANDS[input.brand].host
  const decision = await worker('GET', host, input.url)
  const isRedirect = (expected.status === 301 || expected.status === 302) && isEditorialBrandKey(input.brand)
  const got: Answer | 'pass' =
    decision.action === 'redirect'
      ? { status: decision.status, location: decision.headers.Location ?? null, cacheControl: decision.headers['Cache-Control'] ?? null }
      : 'pass'

  if (isRedirect ? got === 'pass' || !same(expected, got) : got !== 'pass') {
    totals.workerDiffs++
    differ('worker', input, isRedirect ? expected : 'pass', got)
  }

  if (isRedirect) {
    totals.redirects++
  } else {
    totals.passes++
  }

  // A sample again by HEAD (the same answer), by POST and on the hosts the Worker never answers (always passed).
  if (totals.urls % 20 === 0) {
    const head = await worker('HEAD', host, input.url)

    if (JSON.stringify(head) !== JSON.stringify(decision)) {
      totals.workerDiffs++
      differ('worker HEAD', input, decision, head)
    }

    totals.otherMethods++

    for (const method of ['POST', 'OPTIONS']) {
      const other = await worker(method, host, input.url)

      totals.otherMethods++

      if (other.action !== 'pass') {
        totals.workerDiffs++
        differ(`worker ${method}`, input, 'pass', other)
      }
    }

    const { domain, stagingHost } = BRANDS[input.brand]
    const otherHosts = [host === domain ? `www.${domain}` : domain, stagingHost, `${host}.`, `${input.brand}.localhost`, 'example.com', BRANDS.clearview.host]

    for (const otherHost of otherHosts) {
      const other = await worker('GET', otherHost, input.url)

      totals.otherHosts++

      if (other.action !== 'pass') {
        totals.workerDiffs++
        differ(`worker on ${otherHost}`, input, 'pass', other)
      }
    }
  }
}

if (options.oracle) {
  const lines = createInterface({ input: createReadStream(options.oracle), crlfDelay: Infinity })
  const sources = new Map<string, number>()

  for await (const line of lines) {
    if (!line) {
      continue
    }

    const [brand, url, status, location, cacheControl, source] = JSON.parse(line) as [BrandKey, string, number, string | null, string | null, string]

    sources.set(source, (sources.get(source) ?? 0) + 1)
    await check({ brand, url }, { status, location, cacheControl })
  }

  console.log(`oracle ${options.oracle}, URLs by source:`, Object.fromEntries(sources))
} else {
  buildInputs()
  printCounts()

  for (const input of inputs) {
    await check(input, null)
  }
}

console.log('answers by status (0: the proxy does not send the URL to the handler):', Object.fromEntries([...statuses].sort()))
console.log(
  `${totals.urls} URLs: ${totals.redirects} redirects the Worker must answer, ${totals.passes} it must pass; ` +
    `also ${totals.otherMethods} checks by HEAD, POST and OPTIONS and ${totals.otherHosts} on other hosts`,
)
console.log(`handler differences: ${options.oracle ? totals.handlerDiffs : 'n/a (no --oracle)'}`)
console.log(`worker differences:  ${totals.workerDiffs}`)

if (diffs.length > 0) {
  console.log(diffs.join('\n'))
  process.exit(1)
}

process.exit(0)
