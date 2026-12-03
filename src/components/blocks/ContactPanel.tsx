import { ContactPanel as ContactPanelSection } from '@/components/sections/ContactPanel'
import { toHeading } from '@/sanity/heading'

import { contactFormProps } from './contact-form-props'
import type { BlockProps } from './types'

/** Contact form panel: the Contact form's fields and sending in a light panel. Text keeps stega for click-to-edit. */
export function ContactPanel({ block, brand }: BlockProps<'contactPanel'>) {
  return (
    <ContactPanelSection
      headingId={`${block._key}-heading`}
      heading={toHeading(block.heading)}
      text={block.text ?? ''}
      successText={block.successText ?? ''}
      {...contactFormProps(block, brand)}
    />
  )
}
