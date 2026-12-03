import { ContactForm as ContactFormSection } from '@/components/sections/ContactForm'
import { toHeading } from '@/sanity/heading'
import { toImage } from '@/sanity/image'

import { contactFormProps } from './contact-form-props'
import type { BlockProps } from './types'

/** The Contact page block. Every string comes from the block and keeps stega for click-to-edit. */
export function ContactForm({ block, brand }: BlockProps<'contactForm'>) {
  return (
    <ContactFormSection
      breadcrumb={[{ label: block.breadcrumbHomeLabel ?? '', href: '/' }, { label: block.breadcrumbLabel ?? '' }]}
      heading={toHeading(block.heading)}
      standfirst={block.standfirst ?? ''}
      image={toImage(block.image)}
      {...contactFormProps(block, brand)}
    />
  )
}
