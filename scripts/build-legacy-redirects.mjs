#!/usr/bin/env node
/**
 * Turns the legacy redirect map CSV into the shards the site reads:
 *
 *   node scripts/build-legacy-redirects.mjs [--map <redirects.csv>]
 *
 * The CSV has a header row and the columns `legacy_url, domain, method, id,
 * target_url, brand`. Each row becomes an entry `{ [legacy key]: target }` in
 * `data/legacy-redirects/{shard}.json`. Keys hold no domain, so the same path
 * on two domains is one entry. An article target is stored with its canonical
 * brand, `{brand}:/archive/{id}/{slug}` or, for an article brought into the CMS,
 * `{brand}:/posts/{slug}` or `clearview:/resource/{slug}`, and may sit on another
 * brand than the legacy URL; any other target is a bare path on the legacy URL's
 * own brand.
 * A map without the `brand` column (older runs) gives bare paths only. Keys,
 * shards and values come from `src/lib/legacy-redirects.ts`, which Node loads
 * directly (Node 22.18+).
 *
 * The bare article script with a trailing slash (`/html/article.php/`,
 * `/article.php/`) is also stored without it, so either spelling resolves.
 * Keys are stored in lower case (foldLegacyKeyCase), so a URL whose title
 * differs from the sitemap's only in case resolves; spellings that differ only
 * in case but lead to different articles also keep their own keys.
 * Each article title also gets a loose key (legacyLooseKey: no punctuation, no
 * `/html/`), the fallback for links that spell a title differently; a title
 * shared by several articles leads to the one with the highest legacy id (the
 * CSV `id` for a post or resource target).
 *
 * Fails, writing nothing, on a target off its brand's host, a target path
 * starting `//` or holding a backslash, a target that is not an article's off
 * the legacy URL's own brand, a ClearView target that is not a resource, or one
 * key with two different targets.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import { BRANDS, EDITORIAL_BRAND_KEYS, isBrandKey } from '../src/brands.ts'
import {
  LEGACY_REDIRECTS_DIR,
  legacyKey,
  legacyShard,
  legacyTargetValue,
  foldLegacyKeyCase,
  looseLegacyKeys,
} from '../src/lib/legacy-redirects.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
/** Legacy apex domain -> editorial brand key. */
const DOMAIN_BRAND = new Map(EDITORIAL_BRAND_KEYS.map((key) => [BRANDS[key].domain, key]))
/** A target may name the brand's primary host or its apex. */
const onBrandHost = (hostname, key) => hostname === BRANDS[key].host || hostname === BRANDS[key].domain
/** An article's target path: its archive page, or the post or ClearView resource it became. */
const ARTICLE_TARGET = /^\/(?:archive|posts|resource)\//
/** The bare article script, kept under both spellings. */
const BARE_ARTICLE_SCRIPT = /^\/(?:html\/)?article\.php\/$/

const { values } = parseArgs({
  options: {
    map: { type: 'string', default: path.join(homedir(), 'wb-archive-data/redirects/redirects.csv') },
  },
})

/** Splits one CSV line, honouring double-quoted cells. */
function cells(line) {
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

const lines = (await readFile(values.map, 'utf8')).split('\n').filter(Boolean)
const column = Object.fromEntries(cells(lines[0]).map((name, index) => [name, index]))

for (const name of ['legacy_url', 'domain', 'target_url']) {
  if (!(name in column)) {
    throw new Error(`${values.map}: missing column ${name}`)
  }
}

const shards = new Map()
/** Legacy id of each post or resource target, whose path holds none: ranks reused titles (looseLegacyKeys). */
const legacyIds = new Map()
const errors = []
let entries = 0
let crossBrand = 0

function add(key, value) {
  const shard = legacyShard(key)
  const map = shards.get(shard) ?? {}

  if (key in map) {
    if (map[key] !== value) {
      errors.push(`two targets for ${key}: ${map[key]} and ${value}`)
    }

    return
  }

  map[key] = value
  shards.set(shard, map)
  entries++
}

for (const line of lines.slice(1)) {
  const row = cells(line)
  const legacy = new URL(row[column.legacy_url])
  const target = new URL(row[column.target_url])
  const domain = row[column.domain]
  const own = DOMAIN_BRAND.get(domain)
  // No brand column: an older map, every target on the legacy URL's own brand.
  const brand = 'brand' in column ? row[column.brand] : own
  const path = target.pathname + target.search

  if (!own || legacy.hostname.replace(/^www\./, '') !== domain) {
    errors.push(`legacy URL off its domain: ${line}`)
    continue
  }

  if (!isBrandKey(brand) || !onBrandHost(target.hostname, brand)) {
    errors.push(`target off its brand's host: ${line}`)
    continue
  }

  // The handler resolves the path against an origin: `//host` or a backslash would leave it.
  if (!/^\/(?![/\\])/.test(path) || path.includes('\\')) {
    errors.push(`target path not a single-slash path: ${line}`)
    continue
  }

  // An article's target (its archive page, or the post or ClearView resource it became:
  // data/archive-moved-to-cms.json) sits on the article's canonical brand and is stored with it.
  const isArticle = 'brand' in column && ARTICLE_TARGET.test(target.pathname)

  // ClearView Publishing carries no archive or posts: only a moved article's resource leads there.
  if (brand === 'clearview' && !(isArticle && target.pathname.startsWith('/resource/'))) {
    errors.push(`ClearView target that is not a resource: ${line}`)
    continue
  }

  if (!isArticle && brand !== own) {
    errors.push(`non-article target off the legacy URL's brand: ${line}`)
    continue
  }

  if (brand !== own) {
    crossBrand++
  }

  const key = legacyKey(legacy.pathname, legacy.searchParams)
  const value = legacyTargetValue(isArticle ? brand : null, path)

  add(key, value)

  const id = Number(row[column.id])

  if (isArticle && !target.pathname.startsWith('/archive/') && Number.isInteger(id) && id > 0) {
    legacyIds.set(value, Math.max(id, legacyIds.get(value) ?? 0))
  }

  if (BARE_ARTICLE_SCRIPT.test(key)) {
    add(key.slice(0, -1), value)
  }
}

if (errors.length > 0) {
  for (const error of errors.slice(0, 20)) {
    console.error(error)
  }

  throw new Error(`${errors.length} bad rows, nothing written`)
}

const exact = new Map([...shards.values()].flatMap((map) => Object.entries(map)))
const { map: folded, exceptions } = foldLegacyKeyCase(exact)
const loose = looseLegacyKeys(exact, legacyIds)
const written = new Map()

for (const [key, value] of [...folded, ...loose]) {
  const shard = legacyShard(key)
  const map = written.get(shard) ?? {}

  map[key] = value
  written.set(shard, map)
}

const out = path.join(ROOT, LEGACY_REDIRECTS_DIR)

await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })

// One entry per line and sorted keys, so a rebuild diffs line by line.
for (const [shard, map] of written) {
  const body = Object.keys(map)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${JSON.stringify(map[key])}`)
    .join(',\n')

  await writeFile(path.join(out, shard), `{\n${body}\n}\n`)
}

console.log(
  `${lines.length - 1} legacy URLs (${crossBrand} to another brand), ${entries} paths, ${folded.size} keys in lower case, ${exceptions} case groups also as spelled, ${loose.size} loose title keys, in ${written.size} shards under ${LEGACY_REDIRECTS_DIR}/`,
)
console.log(
  'After this map is live on Vercel: deploy the legacy redirects Worker from the same commit and purge the legacy prefixes (docs/infrastructure.md, "Legacy redirects").',
)
