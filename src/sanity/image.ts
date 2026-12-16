import { stegaClean } from 'next-sanity'

import type { MediaImage } from '@/components/ui/Media'

import { dataset, projectId } from './env'

/** The image fields the IMAGE fragment projects (and the raw image in a Portable Text body). */
export type SanityImage = {
  asset?: { _ref?: string | null } | null
  crop?: { top?: number | null; bottom?: number | null; left?: number | null; right?: number | null } | null
  hotspot?: { x?: number | null; y?: number | null; width?: number | null; height?: number | null } | null
  alt?: string | null
}

// `image-<hash>-<width>x<height>-<ext>`: Sanity writes the original pixel size into every image asset id.
const ASSET_REF = /^image-([0-9a-f]+)-(\d+)x(\d+)-([a-z0-9]+)$/

// The only shape an image asset's own `url` has: `<hash>-<width>x<height>.<ext>` under this project's dataset.
const ASSET_URL_BASE = `https://cdn.sanity.io/images/${projectId}/${dataset}/`
const ASSET_FILE = /^[0-9a-f]+-\d+x\d+\.[a-z0-9]+$/

/**
 * A dereferenced image asset `url` (`asset->url`), cleaned of stega, or null when it is anything but this project's
 * image on the Sanity CDN. `asset->` follows whatever document the reference names and the Content API accepts writes
 * that never ran Studio validation, so the value is not trusted to land in a CSS `url()` or an `<img src>` unchecked.
 */
export function toAssetUrl(url: string | null | undefined): string | null {
  const clean = stegaClean(url)

  return typeof clean === 'string' && clean.startsWith(ASSET_URL_BASE) && ASSET_FILE.test(clean.slice(ASSET_URL_BASE.length))
    ? clean
    : null
}

const clamp = (value: number) => Math.min(1, Math.max(0, value))

/**
 * Whether an editor placed the hotspot. Opening "Crop image" saves Studio's default (centre, full size) even when
 * nothing was moved, so that counts as unset.
 */
function isSetHotspot(hotspot: SanityImage['hotspot']): hotspot is { x: number; y: number } {
  if (typeof hotspot?.x !== 'number' || typeof hotspot.y !== 'number') {
    return false
  }

  const isDefault = hotspot.x === 0.5 && hotspot.y === 0.5 && (hotspot.width ?? 1) === 1 && (hotspot.height ?? 1) === 1

  return !isDefault
}

// Without a hotspot, a square or upright image is almost always a headshot: focus its upper fifth, so a wide box shows
// the head and shoulders instead of the chest. A landscape image keeps the centre.
const PORTRAIT_MIN_RATIO = 0.9
const PORTRAIT_FOCUS = '50% 33%'
const percent = (value: number) => `${Math.round(clamp(value) * 10000) / 100}%`

/**
 * A Sanity image as a plain, CMS-agnostic MediaImage, or null without an asset.
 * - `src`: the CDN URL with the editor's crop as `rect` and no width; the image loader adds the width per srcset entry.
 * - `width`/`height`: the pixel size after the crop. Read from the asset reference id, not from projected metadata,
 *   so the queries need no asset dereference and a raw Portable Text image works too.
 * - `position`: the focal point as `x% y%` of the cropped image: the editor's hotspot, else the upper fifth of a square
 *   or upright image (PORTRAIT_FOCUS), else unset (centre). Media centres it in the box.
 * - `alt`: the field's alt, else the media library's (`coalesce` in the IMAGE fragment), cleaned of stega; empty when neither exists.
 */
export function toImage(image: SanityImage | null | undefined): MediaImage | null {
  const match = ASSET_REF.exec(stegaClean(image?.asset?._ref) ?? '')

  if (!image || !match) {
    return null
  }

  const [, hash, w, h, ext] = match
  const width = Number(w)
  const height = Number(h)

  // An SVG goes out untouched (no loader parameters), so its crop is not applied either.
  const editorCrop = ext === 'svg' ? null : image.crop
  const crop = {
    top: editorCrop?.top ?? 0,
    bottom: editorCrop?.bottom ?? 0,
    left: editorCrop?.left ?? 0,
    right: editorCrop?.right ?? 0,
  }
  // Rounded as @sanity/image-url rounds its `rect`.
  const left = Math.round(crop.left * width)
  const top = Math.round(crop.top * height)
  const cropWidth = Math.round(width - crop.right * width - left)
  const cropHeight = Math.round(height - crop.bottom * height - top)
  const cropped = left !== 0 || top !== 0 || cropWidth !== width || cropHeight !== height

  const base = `https://cdn.sanity.io/images/${projectId}/${dataset}/${hash}-${width}x${height}.${ext}`
  const src = cropped ? `${base}?rect=${left},${top},${cropWidth},${cropHeight}` : base

  const hotspot = image.hotspot
  const spanX = 1 - crop.left - crop.right
  const spanY = 1 - crop.top - crop.bottom
  const position =
    isSetHotspot(hotspot) && spanX > 0 && spanY > 0
      ? `${percent((hotspot.x - crop.left) / spanX)} ${percent((hotspot.y - crop.top) / spanY)}`
      : cropHeight >= cropWidth * PORTRAIT_MIN_RATIO
        ? PORTRAIT_FOCUS
        : undefined

  return {
    src,
    width: cropWidth,
    height: cropHeight,
    alt: stegaClean(image.alt) ?? '',
    position,
  }
}

/**
 * A Sanity image as a link-preview image (Open Graph), cut to `width`×`height` on the Sanity CDN: the editor's crop
 * first (`rect` from toImage), then a cover crop around the hotspot (`crop=focalpoint`, the hotspot relative to the
 * cropped image). An SVG is rendered as PNG, since link previews do not show SVG, and any other format but JPEG and
 * PNG (WebP, GIF, TIFF) as JPEG, which every link preview reads. Null without an asset.
 */
export function toShareImage(
  image: SanityImage | null | undefined,
  { width = 1200, height = 630 }: { width?: number; height?: number } = {},
): { url: string; width: number; height: number; alt: string } | null {
  const media = toImage(image)

  if (!media) {
    return null
  }

  const [src, rect] = media.src.split('?')
  const focal = /^([\d.]+)% ([\d.]+)%$/.exec(media.position ?? '')
  const params = [
    ...(rect ? [rect] : []),
    `w=${width}`,
    `h=${height}`,
    'fit=crop',
    ...(focal ? ['crop=focalpoint', `fp-x=${Number(focal[1]) / 100}`, `fp-y=${Number(focal[2]) / 100}`] : []),
    ...(src.endsWith('.svg') ? ['fm=png'] : /\.(jpe?g|png)$/.test(src) ? [] : ['fm=jpg']),
  ]

  return { url: `${src}?${params.join('&')}`, width, height, alt: media.alt }
}
