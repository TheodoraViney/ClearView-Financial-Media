import { stegaClean } from 'next-sanity'

import { brandOrigin, EDITORIAL_BRAND_KEYS } from '@/brands'
import type { MediaImage } from '@/components/ui/Media'
import { toImage } from '@/sanity/image'

import type { BlockOf } from './types'

export type PublicationLogo = { key: string; image: MediaImage; href: string }

type Publication = NonNullable<BlockOf<'teamNetwork' | 'recordNetwork'>['publications']>[number]

/**
 * The editorial brands' Brand settings logos (the `publications` projection), in the order of EDITORIAL_BRAND_KEYS.
 * The alt is the logo's own, else the brand title (stega kept for click-to-edit). Each links to the brand's origin, as
 * the Publications cards do.
 */
export function toPublicationLogos(publications: Publication[]): PublicationLogo[] {
  return EDITORIAL_BRAND_KEYS.flatMap((key) => {
    const publication = publications.find((item) => stegaClean(item.key) === key)
    const image = toImage(publication?.logo)

    if (!publication || !image) {
      return []
    }

    return [
      {
        key,
        image: { ...image, alt: stegaClean(image.alt)?.trim() ? image.alt : (publication.title ?? '') },
        href: brandOrigin(key),
      },
    ]
  })
}
