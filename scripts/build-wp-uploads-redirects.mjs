#!/usr/bin/env node
/**
 * Writes the map that redirects old WordPress upload URLs on clearviewpublishing.com to the same file on the Sanity
 * CDN:
 *
 *   pnpm wp-uploads:build [--source-dir <dir>]
 *
 * Reads these files in the source directory (default `.migration-source/`, not in git):
 * - `asset-map.json`, from the events migration (scripts/load-to-sanity.mjs): `.assets` keyed by WordPress
 *   attachment id, each `{ _id, url, filename }`, with the `projectId` and `dataset` the assets live in.
 * - `jotform-docs-assets.json`, optional: the documents Jotform emails and thank-you pages link to, keyed by
 *   WordPress URL, each `{ _id, url, originalFilename }`.
 * - `wp-docs-assets.json`, optional, same shape: the library documents (PDF, .docx, ...) carried on 2026-12-13.
 * - `gam-banner-assets.json`, optional, same shape: the banner images Google Ad Manager creatives load, carried on
 *   2026-12-14.
 *
 * Writes `data/wp-uploads-redirects.json`, `{ [upload key]: CDN URL }`. The key is the decoded, NFC path
 * (`wpUploadsKey` in src/lib/wp-uploads.ts), case kept. A file URL carries `?dl=<original filename>` (PDF and video excepted, they open inline) so a download
 * keeps its name. WordPress's resized copies (`-300x200`, `-scaled`) are not stored: the handler derives them.
 *
 * The CDN project and dataset come from NEXT_PUBLIC_SANITY_PROJECT_ID and NEXT_PUBLIC_SANITY_DATASET (.env.local),
 * else from asset-map.json. Fails, writing nothing, when they disagree with asset-map.json (asset ids are per
 * dataset), on a URL off clearviewpublishing.com or outside /wp-content/uploads/, on an asset id of unknown shape,
 * or on one path with two different assets.
 */
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import { BRANDS } from '../src/brands.ts'
import { WP_UPLOADS_MAP, isWpUploadsPath, sanityAssetUrl, wpUploadsKey } from '../src/lib/wp-uploads.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CLEARVIEW_HOSTS = new Set([BRANDS.clearview.domain, BRANDS.clearview.host, `www.${BRANDS.clearview.domain}`])

const { values } = parseArgs({
  options: {
    'source-dir': { type: 'string', default: path.join(ROOT, '.migration-source') },
  },
})

const sourceDir = path.resolve(values['source-dir'])

async function readJson(name, { optional = false } = {}) {
  try {
    return JSON.parse(await readFile(path.join(sourceDir, name), 'utf8'))
  } catch (error) {
    if (optional && error.code === 'ENOENT') {
      return null
    }

    throw error
  }
}

const assetMap = await readJson('asset-map.json')
// Optional maps keyed by WordPress URL, each `{ _id, originalFilename }`.
const URL_MAPS = { jotform: 'jotform-docs-assets.json', wpDocs: 'wp-docs-assets.json', gamBanners: 'gam-banner-assets.json' }
const urlMaps = Object.fromEntries(
  await Promise.all(Object.entries(URL_MAPS).map(async ([source, name]) => [source, await readJson(name, { optional: true })])),
)

const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID || assetMap.projectId
const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET || assetMap.dataset

if (projectId !== assetMap.projectId || dataset !== assetMap.dataset) {
  throw new Error(
    `asset-map.json holds assets of ${assetMap.projectId}/${assetMap.dataset}, the environment names ${projectId}/${dataset}`,
  )
}

const map = new Map()
const errors = []
const counts = { assetMap: 0, jotform: 0, wpDocs: 0, gamBanners: 0, shared: 0 }

function add(source, wpUrl, assetId, filename) {
  let url

  try {
    url = new URL(wpUrl)
  } catch {
    errors.push(`${source}: not a URL: ${wpUrl}`)
    return
  }

  if (!CLEARVIEW_HOSTS.has(url.hostname) || !isWpUploadsPath(url.pathname)) {
    errors.push(`${source}: not a ClearView upload: ${wpUrl}`)
    return
  }

  const target = sanityAssetUrl(assetId ?? '', projectId, dataset, filename || undefined)

  if (!target) {
    errors.push(`${source}: unknown asset id ${assetId} for ${wpUrl}`)
    return
  }

  const key = wpUploadsKey(url.pathname)
  const existing = map.get(key)

  if (existing !== undefined && existing !== target) {
    errors.push(`${source}: ${key} maps to ${existing} and ${target}`)
    return
  }

  if (existing === undefined) {
    map.set(key, target)
    counts[source]++
  } else {
    counts.shared++
  }
}

for (const asset of Object.values(assetMap.assets)) {
  add('assetMap', asset.url, asset._id, asset.filename)
}

for (const [source, entries] of Object.entries(urlMaps)) {
  for (const [wpUrl, asset] of Object.entries(entries ?? {})) {
    add(source, wpUrl, asset._id, asset.originalFilename)
  }
}

if (errors.length > 0) {
  for (const error of errors.slice(0, 20)) {
    console.error(error)
  }

  throw new Error(`${errors.length} bad entries, nothing written`)
}

// One entry per line and sorted keys, so a rebuild diffs line by line.
const body = [...map.keys()]
  .sort()
  .map((key) => `${JSON.stringify(key)}:${JSON.stringify(map.get(key))}`)
  .join(',\n')

await writeFile(path.join(ROOT, WP_UPLOADS_MAP), `{\n${body}\n}\n`)

console.log(
  `${map.size} upload paths in ${WP_UPLOADS_MAP}: ${counts.assetMap} from asset-map.json, ${Object.entries(URL_MAPS)
    .map(([source, name]) => `${counts[source]} from ${name}${urlMaps[source] ? '' : ' (not found, skipped)'}`)
    .join(', ')}, ${counts.shared} already in the map`,
)
