import data from '../../data/archive-index.json' with { type: 'json' }

import { ARCHIVE_INDEX_BRANDS, type ArchiveIndexData } from './archive-sitemap'

/**
 * Every archived article as the archive sitemap lists it: id, canonical brand and slug hash. Bundled into the proxy,
 * which ships no data files: Next applies `outputFileTracingIncludes` to routes only. About 1.3 MB, decoded once
 * per instance, a fixed size however many articles are requested. Articles moved to the CMS are not in it.
 */
const INDEX = data as ArchiveIndexData

type Decoded = { ids: DataView; hashes: DataView; brands: Uint8Array }

let decoded: Decoded | undefined

function bytes(base64: string): Uint8Array {
  return Uint8Array.from(Buffer.from(base64, 'base64'))
}

function decode(): Decoded {
  const ids = bytes(INDEX.ids)
  const hashes = bytes(INDEX.hashes)

  return {
    ids: new DataView(ids.buffer),
    hashes: new DataView(hashes.buffer),
    brands: bytes(INDEX.brands),
  }
}

export type ArchiveIndexEntry = { brand: (typeof ARCHIVE_INDEX_BRANDS)[number]; slugHash: number }

/** The article's canonical brand and slug hash (archiveSlugHash), or undefined when the archive has no such article. */
export function archiveIndexEntry(id: number): ArchiveIndexEntry | undefined {
  decoded ??= decode()

  let low = 0
  let high = INDEX.count - 1

  while (low <= high) {
    const middle = (low + high) >>> 1
    const value = decoded.ids.getUint32(middle * 4, true)

    if (value === id) {
      return { brand: ARCHIVE_INDEX_BRANDS[decoded.brands[middle]], slugHash: decoded.hashes.getUint32(middle * 4, true) }
    }

    if (value < id) {
      low = middle + 1
    } else {
      high = middle - 1
    }
  }

  return undefined
}
