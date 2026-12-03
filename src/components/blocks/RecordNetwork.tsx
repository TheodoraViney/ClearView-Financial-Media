import { RecordNetwork as RecordNetworkSection } from '@/components/sections/RecordNetwork'
import { toHeading } from '@/sanity/heading'
import { toImage } from '@/sanity/image'

import { toPublicationLogos } from './publication-logos'
import type { BlockProps } from './types'

/** Record and publications. Text keeps stega for click-to-edit; the logos come from Brand settings. */
export function RecordNetwork({ block }: BlockProps<'recordNetwork'>) {
  return (
    <RecordNetworkSection
      recordHeadingId={`${block._key}-record`}
      networkHeadingId={`${block._key}-network`}
      recordImage={toImage(block.recordImage)}
      recordHeading={toHeading(block.recordHeading)}
      recordText={block.recordText?.length ? block.recordText : null}
      statement={block.statement ?? ''}
      logos={toPublicationLogos(block.publications ?? [])}
      networkHeading={toHeading(block.networkHeading)}
      networkText={block.networkText?.length ? block.networkText : null}
      quote={block.quote?.length ? block.quote : null}
      quoteCaption={block.quoteCaption ?? ''}
    />
  )
}
