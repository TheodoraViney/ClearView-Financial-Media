import { Container } from '@/components/ui/Container'
import { Heading } from '@/components/ui/Heading'
import { type HeadingValue } from '@/sanity/heading'

import { ContactFormFields, type ContactFormFieldsProps } from './ContactForm.client'

/**
 * The contact panel (design wb-g-about v1.3 "contact"), 80 below the block above and 64 / 80 above the footer. A
 * 4px-radius `surface-subtle` panel with a 1px `border` ring, padding 24 / 40 / 48 (48 from 1200).
 * - From lg (1024, the design's own switch): 14 columns, gap 32; heading and text (gap 16) in columns 1–6, the form in
 *   columns 8–14 with 16 above and below.
 * - Below: stacked, gap 24 on mobile and 32 on tablet.
 * The form is the Contact form (same fields, checks and sending); after sending, the message, a grey line and a text
 * button back to the form take its place.
 */
export function ContactPanel({
  headingId,
  heading,
  text,
  ...form
}: {
  headingId: string
  heading: HeadingValue | null
  text: string
} & ContactFormFieldsProps) {
  return (
    <Container className="mt-20 pb-16 md:pb-20 header:px-16">
      <section
        aria-labelledby={heading ? headingId : undefined}
        className="grid gap-6 rounded-sm bg-surface-subtle p-6 inset-ring inset-ring-border md:gap-8 md:p-10 lg:grid-cols-14 header:p-12"
      >
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-6">
          {heading && (
            <Heading as={heading.as} id={headingId} className="text-heading-section font-medium text-pretty">
              {heading.text}
            </Heading>
          )}
          {text && <p className="text-base leading-copy text-pretty text-grey">{text}</p>}
        </div>

        <div className="min-w-0 lg:col-span-7 lg:col-start-8 lg:py-4">
          <ContactFormFields {...form} look="panel" labelledBy={heading ? headingId : undefined} />
        </div>
      </section>
    </Container>
  )
}
