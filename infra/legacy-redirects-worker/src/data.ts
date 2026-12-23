import type { BrandKey } from '../../../src/brands'
import { movedToCms } from '../../../src/lib/archive-moved'
import type { LegacyRedirectData } from '../../../src/lib/legacy-resolve'

/**
 * The Worker's readers of the legacy redirect data: the same map shards the site ships, and the archive lookup, as
 * static assets built from the repo's `data/` (`scripts/build-assets.ts`). Nothing is read at start-up: a file is
 * fetched through the assets binding when a request first needs it and kept, parsed, for the life of the isolate.
 */

/** The layout of the assets. `scripts/build-assets.ts` writes it, the readers below read it. */
export const SHARDS_PATH = 'legacy-redirects'
export const ARCHIVE_PATH = 'archive'
export const ARCHIVE_MANIFEST = 'manifest.json'

/** Archived articles per lookup file: article `id` is in file `id >>> ARCHIVE_BUCKET_BITS`. */
export const ARCHIVE_BUCKET_BITS = 9

/** How many lookup files there are: every one from 0 exists, so a missing file is an error, never "no article". */
export type ArchiveManifest = { buckets: number }

/** One lookup file: the canonical brand and slug of each archived article in its id range. */
export type ArchiveBucket = Record<string, [brand: BrandKey, slug: string]>

/*
 * Memory. An isolate has 128 MB. A parsed shard takes about 290 KB (all 256: 73 MB), a parsed lookup file about
 * 60 KB (all 410: 24 MB), measured in V8. The caps keep the two under 37 MB and 15 MB; past a cap the entry unused
 * longest goes and is read again when next needed.
 */
const MAX_SHARDS = 128
const MAX_BUCKETS = 256

export interface AssetsBinding {
  fetch(request: Request): Promise<Response>
}

/** `files` keeps the least recently used entry first. A failed read is not kept, so the next request tries again. */
function cached<T>(files: Map<string, Promise<T>>, max: number, name: string, load: () => Promise<T>): Promise<T> {
  let file = files.get(name)

  if (file) {
    files.delete(name)
  } else {
    file = load()
    file.catch(() => files.delete(name))

    if (files.size >= max) {
      files.delete(files.keys().next().value as string)
    }
  }

  files.set(name, file)

  return file
}

async function readJson<T>(assets: AssetsBinding, path: string): Promise<T> {
  // The host is ignored: the binding serves the file at this path.
  const response = await assets.fetch(new Request(`https://assets.invalid/${path}`))

  if (response.status !== 200) {
    await response.body?.cancel()
    throw new Error(`asset ${path}: ${response.status}`)
  }

  return (await response.json()) as T
}

const shards = new Map<string, Promise<Record<string, string>>>()
const buckets = new Map<string, Promise<ArchiveBucket>>()
let manifest: Promise<ArchiveManifest> | undefined

function archiveManifest(assets: AssetsBinding): Promise<ArchiveManifest> {
  if (!manifest) {
    const read = readJson<ArchiveManifest>(assets, `${ARCHIVE_PATH}/${ARCHIVE_MANIFEST}`)
    read.catch(() => {
      manifest = undefined
    })
    manifest = read
  }

  return manifest
}

/** The article's brand and slug, or undefined when the archive has no such article. Rejects when a file cannot be read. */
async function archiveEntry(assets: AssetsBinding, id: number): Promise<ArchiveBucket[string] | undefined> {
  const bucket = id >>> ARCHIVE_BUCKET_BITS

  if (bucket >= (await archiveManifest(assets)).buckets) {
    return undefined
  }

  const name = `${bucket}.json`
  const entries = await cached(buckets, MAX_BUCKETS, name, () => readJson<ArchiveBucket>(assets, `${ARCHIVE_PATH}/${name}`))

  return Object.hasOwn(entries, id) ? entries[id] : undefined
}

/** The readers resolveLegacyRedirect takes, over the assets binding. */
export function legacyRedirectData(assets: AssetsBinding): LegacyRedirectData {
  return {
    shard: (name) => cached(shards, MAX_SHARDS, name, () => readJson<Record<string, string>>(assets, `${SHARDS_PATH}/${name}`)),
    archiveIndexEntry: async (id) => {
      const entry = await archiveEntry(assets, id)

      return entry && { brand: entry[0] }
    },
    archiveSitemapSlug: async (brand, id) => {
      const entry = await archiveEntry(assets, id)

      return entry && entry[0] === brand ? entry[1] : undefined
    },
    // 53 articles, bundled with the code from data/archive-moved-to-cms.json.
    movedToCms,
  }
}
