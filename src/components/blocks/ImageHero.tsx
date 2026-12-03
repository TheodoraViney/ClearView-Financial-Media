import { stegaClean } from 'next-sanity'

import { ImageHero as ImageHeroSection } from '@/components/sections/ImageHero'
import { resolveHref } from '@/lib/links'
import { toHeading } from '@/sanity/heading'
import { toImage } from '@/sanity/image'

import type { BlockProps } from './types'

/** Hero with image. Text keeps stega for click-to-edit; the button goes through resolveHref (scheme allowlist, `#id`). */
export function ImageHero({ block, brand, lead }: BlockProps<'imageHero'> & { lead: boolean }) {
  // Blocks stored before the Look switch have no value and keep the Landing look.
  const layout = stegaClean(block.layout) === 'intro' ? 'intro' : 'landing'
  const href = layout === 'landing' ? resolveHref(block.button, brand) : null
  const label = block.button?.label ?? ''

  return (
    <ImageHeroSection
      breadcrumb={[{ label: block.breadcrumbHomeLabel ?? '', href: '/' }, { label: block.breadcrumbLabel ?? '' }]}
      layout={layout}
      eyebrow={layout === 'landing' ? (block.eyebrow ?? '') : ''}
      heading={toHeading(block.heading)}
      standfirst={block.standfirst ?? ''}
      button={href && label ? { href, label } : null}
      image={toImage(block.image)}
      priority={lead}
    />
  )
}
