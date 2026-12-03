import { RichText, type RichTextValue } from '@/components/sections/article/ArticleBody'
import { Container } from '@/components/ui/Container'
import { Heading } from '@/components/ui/Heading'
import { Media, type MediaImage } from '@/components/ui/Media'
import { PullQuote } from '@/components/ui/PullQuote'
import { type HeadingValue } from '@/sanity/heading'

export type RecordNetworkLogo = { key: string; image: MediaImage; href: string }

/**
 * The record and the publishing network side by side (design wb-g-about v1.3), 80 below the block above, under one
 * top rule with 32 (mobile) / 40 above the content.
 * - From the header breakpoint (1200): 12 columns, gap 32; the record in columns 1–6, the network in columns 7–12.
 * - Below: stacked, gap 40 on mobile and 48 on tablet.
 * Record: the photo (400 high from 1200, 8:5 below), then 32 below it the H2 and text (24 above and below the text),
 * then 32 below the accent line under a rule (20/24, 24 above and below).
 * Network: the logos centred on a grey panel 240 / 320 / 400 high (padding 24 / 40, gap 32 / 40 / 48), each 32 / 40
 * from md high at its own ratio; then 32 below the H2 and text, then the quote under a rule. From 1200 the text keeps
 * 40 clear on the right, as the design. Each logo links to its publication's site in the same tab, like the
 * Publications cards.
 */
export function RecordNetwork({
  recordHeadingId,
  networkHeadingId,
  recordImage,
  recordHeading,
  recordText,
  statement,
  logos,
  networkHeading,
  networkText,
  quote,
  quoteCaption,
}: {
  recordHeadingId: string
  networkHeadingId: string
  recordImage: MediaImage | null
  recordHeading: HeadingValue | null
  recordText: RichTextValue | null
  statement: string
  logos: RecordNetworkLogo[]
  networkHeading: HeadingValue | null
  networkText: RichTextValue | null
  quote: RichTextValue | null
  quoteCaption: string
}) {
  return (
    <Container className="mt-20 header:px-16">
      <div className="grid items-start gap-10 border-t border-border pt-8 md:gap-12 md:pt-10 header:grid-cols-12 header:gap-8">
        <section
          aria-labelledby={recordHeading ? recordHeadingId : undefined}
          className="flex min-w-0 flex-col gap-8 header:col-span-6"
        >
          {/*
            sizes, height × 16/9 where the box crops the photo at the sides: from 1200 columns 1–6 are 640 wide at the
            1440 frame and 400 high → 400 × 16/9 ≈ 711px. Below, 8:5 → 1.11 × the width.
          */}
          {recordImage && (
            <Media
              image={recordImage}
              sizes="(min-width: 75rem) 711px, 112vw"
              placeholder={false}
              className="aspect-8/5 w-full bg-surface-thumb header:aspect-auto header:h-100"
            />
          )}

          <div className="flex flex-col gap-8">
            <div className="flex flex-col header:pr-10">
              {recordHeading && (
                <Heading as={recordHeading.as} id={recordHeadingId} className="text-heading-section font-medium text-pretty">
                  {recordHeading.text}
                </Heading>
              )}
              {recordText && <RichText value={recordText} className="py-6" />}
            </div>
            {statement && (
              <p className="border-t border-border py-6 text-title-lg font-medium text-pretty text-accent header:pr-10">
                {statement}
              </p>
            )}
          </div>
        </section>

        <section
          aria-labelledby={networkHeading ? networkHeadingId : undefined}
          className="flex min-w-0 flex-col gap-8 header:col-span-6 header:col-start-7"
        >
          {logos.length > 0 && (
            <ul
              aria-label="Publications"
              className="flex h-60 flex-col items-center justify-center gap-8 overflow-hidden rounded-sm bg-surface-thumb p-6 md:h-80 md:gap-10 md:p-10 header:h-100 header:gap-12"
            >
              {logos.map((logo) => (
                <li key={logo.key} className="flex max-w-full">
                  <a
                    href={logo.href}
                    className="flex max-w-full transition-opacity duration-180 ease-out hover:opacity-70"
                  >
                    {/* The box takes the logo's own ratio; SVG logos go out untouched, 256px bounds the rest. */}
                    <span
                      className="block h-8 max-w-full md:h-10"
                      style={{ aspectRatio: `${logo.image.width} / ${logo.image.height}` }}
                    >
                      <Media image={logo.image} sizes="256px" fit="contain-center" className="size-full" />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-col">
            {networkHeading && (
              <Heading
                as={networkHeading.as}
                id={networkHeadingId}
                className="text-heading-section font-medium text-pretty header:pr-10"
              >
                {networkHeading.text}
              </Heading>
            )}
            {networkText && <RichText value={networkText} className="py-6 header:pr-10" />}
          </div>

          {quote && <PullQuote quote={<RichText value={quote} size="inherit" />} cite={quoteCaption} variant="statement" />}
        </section>
      </div>
    </Container>
  )
}
