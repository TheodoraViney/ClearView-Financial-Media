import { Breadcrumb, type BreadcrumbItem } from '@/components/ui/Breadcrumb'
import { Container } from '@/components/ui/Container'
import { Heading } from '@/components/ui/Heading'
import { Media, type MediaImage } from '@/components/ui/Media'
import { type HeadingValue } from '@/sanity/heading'

import { ContactFormFields, type ContactFormFieldsProps } from './ContactForm.client'

const HEADING_ID = 'contact-title'

/**
 * The Contact page (design wb-g-contact v1.3). Breadcrumb 32 / 40 from the top, the grid 24 below it; 64 / 80 under
 * it. Sides 16 / 32 / 64 (64 from 1200, as the design's own breakpoint). The image box is 360 high everywhere; the
 * photo covers it around its hotspot.
 * - From 1200: 12 columns, gap 32, rows 40 apart. Row 1 is the H1 and standfirst in columns 1–5; row 2 the image in
 *   columns 1–5 and the form in columns 7–12, both from the row's top, so the form starts level with the image.
 * - Below: one column, 32 / 40 between rows, in the order intro (at most 640 wide), form, image (at most 320 wide).
 */
export function ContactForm({
  breadcrumb,
  heading,
  standfirst,
  image,
  ...form
}: {
  breadcrumb: BreadcrumbItem[]
  heading: HeadingValue | null
  standfirst: string
  image: MediaImage | null
} & ContactFormFieldsProps) {
  return (
    <Container className="pt-8 pb-16 md:pt-10 md:pb-20 header:px-16">
      <Breadcrumb items={breadcrumb} />

      <section
        aria-labelledby={heading ? HEADING_ID : undefined}
        className="mt-6 grid grid-cols-1 gap-y-8 md:gap-y-10 header:grid-cols-12 header:gap-x-8"
      >
        <header className="row-start-1 flex min-w-0 max-w-160 flex-col gap-4 header:col-span-5 header:max-w-none">
          {heading && (
            <Heading as={heading.as} id={HEADING_ID} className="text-heading-section font-medium">
              {heading.text}
            </Heading>
          )}
          {standfirst && <p className="text-base leading-copy text-pretty text-grey">{standfirst}</p>}
        </header>

        {image && (
          <Media
            image={image}
            // The box (320 / 528 × 360) crops the sides of a landscape photo: box height × 16/9.
            sizes="40rem"
            placeholder={false}
            className="row-start-3 h-90 w-full max-w-80 self-start bg-surface-thumb header:col-span-5 header:row-start-2 header:max-w-none"
          />
        )}

        <div className="row-start-2 min-w-0 self-start header:col-span-6 header:col-start-7">
          <ContactFormFields {...form} labelledBy={heading ? HEADING_ID : undefined} />
        </div>
      </section>
    </Container>
  )
}
