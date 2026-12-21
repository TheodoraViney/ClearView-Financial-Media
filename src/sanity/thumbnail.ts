import { dataset, projectId } from '@/sanity/env'

// `image-<hash>-<width>x<height>-<ext>` → a small square thumbnail from the Sanity CDN.
const ASSET_REF = /^image-([0-9a-f]+)-(\d+x\d+)-([a-z0-9]+)$/

/** A 66 px square thumbnail of an image asset, for Studio lists; null when the ref is not an image asset. */
export function thumbnailUrl(ref: string | null | undefined): string | null {
  const match = ref ? ASSET_REF.exec(ref) : null

  return match
    ? `https://cdn.sanity.io/images/${projectId}/${dataset}/${match[1]}-${match[2]}.${match[3]}?w=66&h=66&fit=crop&auto=format`
    : null
}
