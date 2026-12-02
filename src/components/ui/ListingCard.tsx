import Link from 'next/link'
import { useId, type ReactNode } from 'react'

import { cx } from './cx'
import { Media, type MediaImage } from './Media'
import { Meta } from './Meta'

/** The look of the status tag (listing-card v1.2), see ListingStatusVariant in src/lib/shared-listings.ts. */
export type ListingCardStatusVariant = 'open' | 'upcoming' | 'neutral' | 'closed'

export type ListingCardStatus = { label: string; variant: ListingCardStatusVariant; detail?: string | null }

/**
 * How the card shows the record's image:
 * - `wordmark` (listing-card v1.2: awards editions and events): a full-bleed 16:9 band on top, the logo contained on
 *   the masthead navy with 24 / 32 padding (a neutral grey band without one), then the title, the location over the
 *   date, and the status tag on its own row under a rule.
 * - `cover` (research reports): a research report cover (portrait), contained and centred on `light` in a 160px band
 *   inside the card's padding, the date and status on one meta line at the foot.
 */
export type ListingCardImageKind = 'wordmark' | 'cover'

const STATUS_VARIANTS: Record<ListingCardStatusVariant, string> = {
  open: 'bg-white text-accent inset-ring inset-ring-masthead',
  upcoming: 'bg-surface-thumb text-foreground',
  neutral: 'bg-surface-thumb text-accent',
  closed: 'bg-surface-thumb text-grey',
}

// Contained in the cover band, the image is as wide as its ratio allows at 160px high, at most about a card's width.
const MAX_COVER_WIDTH = 320

const TITLE_HOVER = 'transition-colors duration-180 ease-out group-hover:text-accent group-focus-visible:text-accent'

/**
 * One record of a shared listing as a bordered card. With href the whole card is the link; without it, plain. Cards
 * in a grid row stretch to the same height. The picture is decorative: the title names the record.
 */
export function ListingCard({
  href,
  title,
  ariaLabel,
  location,
  date,
  status,
  statusLabel,
  image,
  imageKind,
}: {
  href: string | null
  title: string
  /** `wordmark` with href: the link's accessible name (title, location, date, status). Stega-free. */
  ariaLabel?: string
  location?: string | null
  date?: string | null
  status?: ListingCardStatus | null
  /** `cover` only: screen-reader prefix of the status tag, e.g. "Status: ". */
  statusLabel?: string
  image: MediaImage | null
  imageKind: ListingCardImageKind
}) {
  const titleId = useId()

  if (imageKind === 'cover') {
    return (
      <CardLink href={href} labelledBy={titleId} className="gap-3 bg-white p-4 inset-ring inset-ring-border">
        {image ? (
          <div className="h-40 w-full shrink-0 overflow-hidden rounded-sm bg-light">
            <Media
              image={{ ...image, alt: '' }}
              sizes={`${Math.min(Math.ceil((160 * image.width) / image.height), MAX_COVER_WIDTH)}px`}
              fit="contain-center"
              placeholder={false}
              className="size-full"
            />
          </div>
        ) : (
          <div aria-hidden className="h-40 w-full shrink-0 rounded-sm bg-light" />
        )}
        <h3 id={titleId} className={cx('text-base leading-copy font-medium text-pretty wrap-anywhere', href && TITLE_HOVER)}>
          {title}
        </h3>
        {(date || status) && (
          <Meta
            items={date ? [date] : []}
            spacing="relaxed"
            tag={status && <span className={status.variant === 'open' ? 'text-accent' : undefined}>{status.label}</span>}
            tagLabel={statusLabel}
            tagPosition="end"
            className="mt-auto leading-none"
          />
        )}
      </CardLink>
    )
  }

  return (
    <CardLink
      href={href}
      label={ariaLabel}
      labelledBy={titleId}
      className="overflow-hidden border border-border bg-white transition-colors duration-180 ease-out hover:bg-surface-subtle focus-visible:bg-surface-subtle"
    >
      <div
        className={cx(
          'flex aspect-video w-full shrink-0 overflow-hidden',
          image ? 'bg-masthead px-8 py-6' : 'bg-surface-thumb',
        )}
      >
        {image && (
          <Media
            image={{ ...image, alt: '' }}
            sizes="(min-width: 26.25rem) 20rem, 100vw"
            fit="contain-center"
            placeholder={false}
            className="size-full transition-transform duration-400 ease-out motion-safe:group-hover:scale-104 motion-safe:group-focus-visible:scale-104"
          />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3 px-5 pt-5 pb-6">
        <h3 id={titleId} className={cx('text-base leading-title font-medium text-pretty wrap-anywhere', href && TITLE_HOVER)}>
          {title}
        </h3>
        {(location || date) && (
          <p className="flex flex-col gap-1 text-caption wrap-anywhere">
            {location && <span className="text-grey">{location}</span>}
            {date && <span className="text-foreground">{date}</span>}
          </p>
        )}
        {/* Pushes the status row to the card's foot, so the rows of a grid line up. */}
        <span aria-hidden className="flex-auto" />
        {status && (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border pt-4">
            <span
              className={cx(
                'inline-flex h-6 items-center rounded-sm px-2 text-caption leading-none whitespace-nowrap',
                STATUS_VARIANTS[status.variant],
              )}
            >
              {status.label}
            </span>
            {status.detail && <span className="text-caption text-grey wrap-anywhere">{status.detail}</span>}
          </div>
        )}
      </div>
    </CardLink>
  )
}

/** The card's box: a link when it has href (named by `label`, else by the title), else an article. */
function CardLink({
  href,
  label,
  labelledBy,
  className,
  children,
}: {
  href: string | null
  label?: string
  labelledBy: string
  className: string
  children: ReactNode
}) {
  const classes = cx(
    'group flex min-w-0 flex-1 flex-col rounded-sm text-foreground',
    className,
  )

  if (!href) {
    return <article className={classes}>{children}</article>
  }

  return (
    <Link
      href={href}
      prefetch={false}
      aria-label={label || undefined}
      aria-labelledby={label ? undefined : labelledBy}
      className={classes}
    >
      {children}
    </Link>
  )
}
