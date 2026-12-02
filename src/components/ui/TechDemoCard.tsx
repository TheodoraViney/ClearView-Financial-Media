import { type ReactNode } from 'react'

import { ExpandableText } from './ExpandableText.client'
import { Media, type MediaImage } from './Media'

/**
 * shared-shell technology-demo-card: the demonstrating company's logo tile beside the demo. From md two columns, the
 * tile 160 wide (200 from the header breakpoint), 32 apart; below md one column, the tile 160 wide, 16 above the
 * text. Tile: 80 / 96 from md / 112 from the header breakpoint high, white, radius 4, 1px `border` ring, 16 inside,
 * the logo contained at most 40 / 56 from md high; without a logo the company name (16/20.8 500, centred); without a
 * company the tile stays empty. Text, 12 apart: the company (13/13 500 grey), the title (h3 20/24 500) and the
 * description (16/22.4 grey, at most 640 wide). A long description shows cut short with Read more / Show less
 * (`excerpt`, ExpandableText); without labels it shows in full.
 */
export function TechDemoCard({
  title,
  titleAs: Title = 'h3',
  company,
  companyLabel,
  logo,
  description,
  excerpt,
  readMoreLabel,
  showLessLabel,
}: {
  title: string
  titleAs?: 'h3' | 'h4'
  company: string | null
  /** The company name as plain text, the logo's alt text. */
  companyLabel: string | null
  logo: MediaImage | null
  /** The full description, already rendered. */
  description: ReactNode
  /** The cut description; null shows `description` in full. */
  excerpt: string | null
  readMoreLabel: string
  showLessLabel: string
}) {
  const text = 'max-w-160 text-base leading-copy text-pretty text-grey'
  const collapsible = excerpt && readMoreLabel.trim() && showLessLabel.trim()

  return (
    <article className="grid min-w-0 gap-4 md:grid-cols-demo md:gap-8 header:grid-cols-terms">
      <div className="flex h-20 w-40 items-center justify-center rounded-sm bg-white p-4 inset-ring inset-ring-border md:h-24 md:w-full header:h-28">
        {logo ? (
          <Media
            image={{ ...logo, alt: companyLabel ?? logo.alt }}
            // The tile's inner width: 128 on mobile, at most 168 from the header breakpoint.
            sizes="168px"
            fit="contain-center"
            className="h-10 w-full md:h-14"
          />
        ) : (
          company && (
            <span className="text-center text-base leading-title font-medium text-balance wrap-anywhere text-foreground">
              {company}
            </span>
          )
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        {company && <p className="text-caption leading-none font-medium text-grey">{company}</p>}
        <Title className="text-title-lg font-medium text-pretty wrap-anywhere text-foreground">{title}</Title>
        {description &&
          (collapsible ? (
            <ExpandableText
              excerpt={excerpt}
              readMoreLabel={readMoreLabel}
              showLessLabel={showLessLabel}
              subject={title}
              className={text}
            >
              {description}
            </ExpandableText>
          ) : (
            <div className={text}>{description}</div>
          ))}
      </div>
    </article>
  )
}
