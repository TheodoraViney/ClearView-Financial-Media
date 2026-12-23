#!/usr/bin/env node
/**
 * Builds the proxy's archive index from the archive sitemap data:
 *
 *   node scripts/build-archive-index.mjs
 *
 * Reads `data/archive-sitemap/{brand}/*.json` and writes `data/archive-index.json` (src/lib/archive-index.ts reads
 * it). `scripts/build-archive-sitemap.mjs` runs it after writing the sitemap data, so the two never drift.
 */
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  ARCHIVE_INDEX_BRANDS,
  ARCHIVE_INDEX_FILE,
  ARCHIVE_SITEMAP_DIR,
  archiveSlugHash,
} from '../src/lib/archive-sitemap.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const entries = []

for (const [position, brand] of ARCHIVE_INDEX_BRANDS.entries()) {
  const dir = path.join(ROOT, ARCHIVE_SITEMAP_DIR, brand)
  const { files } = JSON.parse(await readFile(path.join(dir, 'index.json'), 'utf8'))

  for (let n = 0; n < files.length; n++) {
    for (const [id, slug] of JSON.parse(await readFile(path.join(dir, `${n}.json`), 'utf8'))) {
      entries.push({ id, hash: archiveSlugHash(slug), brand: position })
    }
  }
}

entries.sort((a, b) => a.id - b.id)

const ids = Buffer.alloc(entries.length * 4)
const hashes = Buffer.alloc(entries.length * 4)
const brands = Buffer.alloc(entries.length)

for (const [i, entry] of entries.entries()) {
  if (i > 0 && entries[i - 1].id === entry.id) {
    throw new Error(`Article ${entry.id} is in two sitemaps, nothing written`)
  }

  ids.writeUInt32LE(entry.id, i * 4)
  hashes.writeUInt32LE(entry.hash, i * 4)
  brands[i] = entry.brand
}

const data = {
  count: entries.length,
  ids: ids.toString('base64'),
  hashes: hashes.toString('base64'),
  brands: brands.toString('base64'),
}

await writeFile(path.join(ROOT, ARCHIVE_INDEX_FILE), `${JSON.stringify(data)}\n`)
console.log(`archive index: ${entries.length} articles`)
