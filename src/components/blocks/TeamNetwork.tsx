import { TeamNetwork as TeamNetworkSection } from '@/components/sections/TeamNetwork'
import { toHeading } from '@/sanity/heading'
import { toImage } from '@/sanity/image'

import { toPublicationLogos } from './publication-logos'
import type { BlockProps } from './types'

export function TeamNetwork({ block }: BlockProps<'teamNetwork'>) {
  return (
    <TeamNetworkSection
      headingId={`${block._key}-heading`}
      heading={toHeading(block.heading)}
      image={toImage(block.image)}
      logos={toPublicationLogos(block.publications ?? [])}
      body={block.body?.length ? block.body : null}
      quote={block.quote?.length ? block.quote : null}
      quoteCaption={block.quoteCaption ?? ''}
    />
  )
}
