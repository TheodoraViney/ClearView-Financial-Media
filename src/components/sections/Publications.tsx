import { AD_SLOT_FITS, AD_SLOT_UNSET, AdSlot } from '@/components/ui/AdSlot'
import { ArrowLink } from '@/components/ui/ArrowLink'
import { Heading } from '@/components/ui/Heading'
import { Media, type MediaImage } from '@/components/ui/Media'
import type { ShellVariant } from '@/components/ui/motion'
import { adPositionLabel, type AdUnitView } from '@/lib/gam'
import { type HeadingLevel } from '@/lib/headings'

export type PublicationCard = {
  key: string
  title: string
  description: string
  href: string
  image: MediaImage
  linkLabel: string
}

export type PublicationsProps = {
  heading: { as: HeadingLevel; text: string } | null
  body?: string
  cards: PublicationCard[]
  /** The "Banner after Publications" unit; null hides the banner on the live site (labelled placeholder in draft). */
  banner: AdUnitView | null
  /** The banner's look: `group` (ClearView, the default) or `publication`. */
  look?: ShellVariant
}

// Card image sizes. Mobile: full width at 3:2, cropped at the sides: × (16/9) / (3/2) ≈ 1.19 → 120vw.
// From md the box is 216 high, so it needs at least 216 × 16/9 = 384px. Tablet: 2/5 of a row of at most
// 1023 − 64 → 384 → 420px. From lg the cards share an auto-fit grid and fewer cards stretch:
// three ≤ 400px tracks → 420px, two → half the row, one → the whole row.
const DESKTOP_SIZES = ['100vw', '50vw', '420px']
const imageSizes = (count: number) =>
  `(min-width: 64rem) ${DESKTOP_SIZES[Math.min(count, 3) - 1]}, (min-width: 48rem) 420px, 120vw`

/**
 * Home intro: the page heading (H1 by default, the level is chosen in the CMS), a short text and one card per editorial publication.
 * Cards stack on mobile, put the image beside the text on tablet and sit in an auto-fit grid on desktop.
 * The banner after the cards (ClearView Banner Position 2) takes the section's gap above it. The design draws it
 * 970 × 90; GAM has no such unit, so it serves 728 × 90, centred in the box.
 */
export function Publications({ heading, body, cards, banner, look = 'group' }: PublicationsProps) {
  return (
    <section className="@container flex flex-col gap-7 border-t border-border px-gutter py-section md:gap-10 lg:gap-16">
      <div className="flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-end lg:gap-8">
        {heading && (
          <Heading
            as={heading.as}
            className="text-heading-lg font-medium text-pretty text-foreground lg:max-w-138 lg:grow lg:basis-110"
          >
            {heading.text}
          </Heading>
        )}
        {body && (
          <p className="max-w-140 text-base text-pretty text-grey lg:ml-auto lg:max-w-none lg:grow-0 lg:basis-96 lg:py-2">
            {body}
          </p>
        )}
      </div>

      {cards.length > 0 && (
        <ul className="flex flex-col gap-6 lg:grid lg:grid-cols-cards lg:items-start lg:gap-8">
          {cards.map((card) => (
            <li key={card.key}>
              <a
                href={card.href}
                className="group flex flex-col gap-5 md:flex-row md:items-center md:gap-6 lg:flex-col lg:items-stretch lg:gap-0"
              >
                <Media
                  image={card.image}
                  sizes={imageSizes(cards.length)}
                  ratio="3/2"
                  zoom="lg"
                  className="md:aspect-auto md:h-54 md:w-2/5 lg:w-full"
                />
                <div className="flex min-w-0 flex-col gap-3 md:flex-1 md:gap-4 md:py-2 lg:py-6 lg:pr-4">
                  <div className="flex flex-col gap-3">
                    <h2 className="text-title-lg font-medium text-foreground">{card.title}</h2>
                    <p className="text-base text-pretty text-grey">{card.description}</p>
                  </div>
                  {card.linkLabel && <ArrowLink variant="default">{card.linkLabel}</ArrowLink>}
                </div>
              </a>
            </li>
          ))}
        </ul>
      )}

      {/* A flex item of the section (the @container), so when hidden, where the column is narrower than the banner or
          with no unit, it takes the gap above it along. */}
      <div role="complementary" aria-label="Advertisement" className={banner ? AD_SLOT_FITS.billboard : AD_SLOT_UNSET}>
        <AdSlot size="billboard" look={look} unit={banner} outline={false} label={adPositionLabel('publications')} />
      </div>
    </section>
  )
}
