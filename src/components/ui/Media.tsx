import Image from 'next/image'
import { type ReactNode } from 'react'

import { cx } from './cx'

/** An image after crop, from `toImage()`: the URL without a width, its pixel size, alt text and the focal point as `x% y%`. */
export type MediaImage = {
  src: string
  width: number
  height: number
  alt: string
  position?: string
}

const RATIOS = {
  '16/9': 'aspect-video',
  '4/3': 'aspect-4/3',
  '3/2': 'aspect-3/2',
  square: 'aspect-square',
}

// Without `ratio` or `thumb` the caller sizes the box through className, e.g. responsive aspect classes.
// `children` render as an overlay layer above the image (slider dots, badges).

// Fixed thumbnail sizes from the design.
const THUMBS = {
  xs: 'size-9',
  sm: 'size-10',
  md: 'size-16 md:size-20',
  // 56px round portrait (Avatar size="lg": speaker card)
  lg: 'size-14',
  // 80 / 112 from md round portrait (Avatar size="xl": judge biography dialog)
  xl: 'size-20 md:size-28',
  report: 'h-10 w-7',
}

// Hover zoom on the parent `group`: `true` on every breakpoint, `'lg'` from desktop only, `'slow'` on every
// breakpoint over 400ms (sponsored content image).
const ZOOM = {
  all: 'transition-transform duration-200 ease-smooth group-hover:scale-102',
  lg: 'transition-transform duration-200 ease-smooth lg:group-hover:scale-102',
  slow: 'transition-transform duration-400 ease-smooth group-hover:scale-102',
}

// `cover` fills the box (focal point centred, see centredPosition) over the `light` placeholder. `contain` shows the whole image
// left-aligned with no placeholder behind it, for logos on a surface.
const FITS = {
  cover: { box: 'bg-light', image: 'object-cover' },
  contain: { box: '', image: 'object-contain object-left' },
  // Centred in the box (award winner logos, awards programme logo).
  'contain-center': { box: '', image: 'object-contain' },
}

/**
 * The focal point (`x% y%` from toImage) centred in an `object-cover` box, as far as the image allows. CSS
 * `object-position: x% y%` would keep the point at the same relative spot in the box instead, so a face high in a
 * portrait stays pinned to the top edge and the head is cut. The box is a size container (`cqw`/`cqh`); the rendered
 * image is the larger of the box and its own ratio, and each offset is clamped so no empty edge shows.
 */
function centredPosition({ position, width, height }: MediaImage): string | undefined {
  const match = /^([\d.]+)% ([\d.]+)%$/.exec(position ?? '')

  if (!match || width <= 0 || height <= 0) {
    return position
  }

  const ratio = width / height
  const axis = (focus: number, box: 'cqw' | 'cqh', rendered: string) =>
    `clamp(100${box} - ${rendered}, 50${box} - ${rendered} * ${focus}, 0px)`
  const renderedWidth = `max(100cqw, 100cqh * ${ratio.toFixed(4)})`
  const renderedHeight = `max(100cqh, 100cqw / ${ratio.toFixed(4)})`

  return `${axis(Number(match[1]) / 100, 'cqw', renderedWidth)} ${axis(Number(match[2]) / 100, 'cqh', renderedHeight)}`
}

/** SVGs bypass the loader (`unoptimized`). */
export const isSvg = (src: string) => src.split('?', 1)[0]?.toLowerCase().endsWith('.svg') ?? false

/**
 * An image in a box. `sizes` is a plain upper bound of the rendered width per breakpoint (vw or px). Where the
 * `object-cover` box crops the sides (fixed height or a ratio narrower than the image), it is box height × 16/9.
 * `natural` lets the image set its own height (full width, no crop), for article bodies.
 * The global loader (src/sanity/image-loader.ts) asks the Sanity CDN for each width; SVGs are served as they are.
 */
export function Media({
  image,
  sizes,
  ratio,
  thumb,
  natural = false,
  zoom = false,
  fit = 'cover',
  priority = false,
  round = false,
  placeholder = true,
  className,
  children,
}: {
  image?: MediaImage | null
  sizes: string
  ratio?: keyof typeof RATIOS
  thumb?: keyof typeof THUMBS
  natural?: boolean
  zoom?: boolean | 'lg' | 'slow'
  fit?: keyof typeof FITS
  priority?: boolean
  /** A circle instead of the small radius, e.g. avatars. A `rounded-full` class would lose to `rounded-sm`. */
  round?: boolean
  /** `false` drops the cover placeholder (`bg-light`), so the parent's own background shows while the image loads or if it fails. */
  placeholder?: boolean
  className?: string
  children?: ReactNode
}) {
  const centred = fit === 'cover' && !natural
  const shared = {
    src: image?.src ?? '',
    sizes,
    unoptimized: image ? isSvg(image.src) : false,
    // `priority` is deprecated in Next 16; the docs recommend eager loading with a high fetch priority for the LCP image.
    loading: priority ? ('eager' as const) : undefined,
    fetchPriority: priority ? ('high' as const) : undefined,
    style: image?.position && centred ? { objectPosition: centredPosition(image) } : undefined,
  }
  const zoomClass = zoom && ZOOM[zoom === true ? 'all' : zoom]

  return (
    <div
      className={cx(
        'relative shrink-0 overflow-hidden',
        round ? 'rounded-full' : 'rounded-sm',
        placeholder && FITS[fit].box,
        // A size container, so centredPosition can measure the box. The image is absolute, so this changes no layout.
        centred && '[container-type:size]',
        ratio && RATIOS[ratio],
        thumb && THUMBS[thumb],
        className,
      )}
    >
      {image &&
        (natural ? (
          <Image {...shared} alt={image.alt} width={image.width} height={image.height} className={cx('h-auto w-full', zoomClass)} />
        ) : (
          <Image {...shared} alt={image.alt} fill className={cx(FITS[fit].image, zoomClass)} />
        ))}
      {children && <div className="absolute inset-0">{children}</div>}
    </div>
  )
}
