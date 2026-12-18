#!/usr/bin/env bun
/**
 * Builds the Worker's static assets from the repo's `data/`, so the Worker and the site ship the same map from the
 * same commit:
 *
 *   assets/legacy-redirects/{00..ff}.json   the map shards, copied byte for byte from data/legacy-redirects/
 *   assets/archive/{n}.json                 the canonical brand and slug of every archived article, by id range
 *   assets/archive/manifest.json            how many of those files there are
 *
 * The archive files are written from the site's own lookups (archiveIndexEntry, then archiveSitemapSlug for that
 * brand), so an article is listed exactly when the site's handler finds it. `assets/` is not committed.
 *
 *   pnpm --filter @wb/legacy-redirects-worker build:assets
 */
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { archiveIndexEntry } from '../../../src/lib/archive-index'
import { ARCHIVE_SITEMAP_DIR, type ArchiveIndexData, type ArchiveSitemapEntry, type ArchiveSitemapIndex } from '../../../src/lib/archive-sitemap'
import { LEGACY_REDIRECTS_DIR } from '../../../src/lib/legacy-redirects'
import { ARCHIVE_BUCKET_BITS, ARCHIVE_MANIFEST, ARCHIVE_PATH, SHARDS_PATH, type ArchiveBucket, type ArchiveManifest } from '../src/data'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../../..')
const ASSETS = path.resolve(HERE, '../assets')

const json = <T>(...segments: string[]) => JSON.parse(readFileSync(path.join(ROOT, ...segments), 'utf8')) as T

rmSync(ASSETS, { recursive: true, force: true })
mkdirSync(path.join(ASSETS, ARCHIVE_PATH), { recursive: true })

// The map: the shards as they are.
const shards = readdirSync(path.join(ROOT, LEGACY_REDIRECTS_DIR)).filter((name) => /^[0-9a-f]{2}\.json$/.test(name))

if (shards.length !== 256) {
  throw new Error(`${LEGACY_REDIRECTS_DIR}: ${shards.length} shards, 256 expected`)
}

cpSync(path.join(ROOT, LEGACY_REDIRECTS_DIR), path.join(ASSETS, SHARDS_PATH), {
  recursive: true,
  filter: (source) => statSync(source).isDirectory() || shards.includes(path.basename(source)),
})

// The archive: every id of the index, with the slug its canonical brand's sitemap data holds for it.
const index = json<ArchiveIndexData>('data/archive-index.json')
const ids = Buffer.from(index.ids, 'base64')
const slugs = new Map<string, Map<number, string>>()

function slugsOf(brand: string): Map<number, string> {
  let bySlug = slugs.get(brand)

  if (!bySlug) {
    bySlug = new Map()

    const files = json<ArchiveSitemapIndex>(ARCHIVE_SITEMAP_DIR, brand, 'index.json').files

    for (let n = 0; n < files.length; n++) {
      for (const [id, slug] of json<ArchiveSitemapEntry[]>(ARCHIVE_SITEMAP_DIR, brand, `${n}.json`)) {
        bySlug.set(id, slug)
      }
    }

    slugs.set(brand, bySlug)
  }

  return bySlug
}

const buckets: ArchiveBucket[] = []
let articles = 0

for (let i = 0; i < index.count; i++) {
  const id = ids.readUInt32LE(i * 4)
  const entry = archiveIndexEntry(id)
  const slug = entry && slugsOf(entry.brand).get(id)

  // In the index but not in its brand's sitemap data: the handler finds no article either.
  if (!entry || slug === undefined) {
    continue
  }

  const bucket = id >>> ARCHIVE_BUCKET_BITS

  while (buckets.length <= bucket) {
    buckets.push({})
  }

  buckets[bucket][id] = [entry.brand, slug]
  articles++
}

buckets.forEach((bucket, n) => writeFileSync(path.join(ASSETS, ARCHIVE_PATH, `${n}.json`), JSON.stringify(bucket)))
writeFileSync(path.join(ASSETS, ARCHIVE_PATH, ARCHIVE_MANIFEST), JSON.stringify({ buckets: buckets.length } satisfies ArchiveManifest))

const size = (dir: string) => readdirSync(dir).reduce((sum, name) => sum + statSync(path.join(dir, name)).size, 0)
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MiB`

console.log(`assets: ${shards.length} shards (${mb(size(path.join(ASSETS, SHARDS_PATH)))}), ${articles} of ${index.count} archived articles in ${buckets.length} files (${mb(size(path.join(ASSETS, ARCHIVE_PATH)))})`)
