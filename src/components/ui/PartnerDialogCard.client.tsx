'use client'

import { useId, useState, type ReactNode } from 'react'

import { cx } from './cx'
import { Dialog } from './Dialog.client'
import { Icon } from './Icon'

// The reveal on a device that hovers, from the header breakpoint only (event page: below it the card is static).
const H = {
  card: 'header:can-hover:hover:bg-surface-subtle header:can-hover:hover:inset-ring-border-plus header:can-hover:focus-within:bg-surface-subtle header:can-hover:focus-within:inset-ring-border-plus',
  logo: 'header:can-hover:absolute header:can-hover:inset-0 header:can-hover:justify-center header:can-hover:pb-6 header:can-hover:group-hover:opacity-0 header:can-hover:group-focus-within:opacity-0',
  details:
    'header:can-hover:pt-6 header:can-hover:pb-15.5 header:can-hover:opacity-0 header:can-hover:group-hover:opacity-100 header:can-hover:group-focus-within:opacity-100',
  name: 'header:can-hover:text-accent',
  site: 'header:can-hover:inline-flex header:can-hover:group-hover:visible header:can-hover:group-hover:opacity-100 header:can-hover:group-focus-within:visible header:can-hover:group-focus-within:opacity-100',
}

const MOTION = 'transition duration-180 ease-out motion-reduce:transition-none'

// 14/14 accent link with a 7×12 chevron, 8 apart, fading to 60% on hover.
const SITE_LINK = 'items-center gap-2 text-sm leading-none text-accent transition-opacity duration-180 ease-out hover:opacity-60'

/**
 * shared-shell event-partner-card `action="modal"`: the whole card is a button that opens the sponsor pop-up.
 * From the header breakpoint on a device that hovers, hover or focus inside swaps the centred logo for the name
 * (16/20.8 500, accent), the description (13/18.2 grey) and, 24px from the bottom left, the "{label} ›" site link,
 * which goes straight to the site in a new tab (its own Tab stop, not the pop-up), over `surface-subtle` with a
 * `border-plus` ring, 180ms ease-out (instant with reduced motion). Below it, and on touch screens, the card is
 * static: the logo above the name and description, no site link; a tap opens the pop-up.
 *
 * Pop-up (`Dialog variant="panel" width="wide"`, up to 960): from md the logo panel (5fr, `surface-subtle`, at least
 * 320 high, padded 48 / 40) beside the text (7fr, padded 40, gap 24): name (h2 20/24 500), the full About, and the
 * "Go to Sponsor Site ›" link at the bottom. One column below md (logo panel at least 160 high, padded 32 / 24; text
 * padded 24). Without an About the description stands in; without either only the logo, name and link show.
 */
export function PartnerDialogCard({
  name,
  logo,
  dialogLogo,
  description,
  about,
  href,
  siteLabel,
  dialogLinkLabel,
  openLabel,
  closeLabel,
  siteAriaLabel,
}: {
  name: string
  /** The card's logo (decorative: the button is named by the company). */
  logo: ReactNode
  /** The pop-up's logo, with its alt text. */
  dialogLogo: ReactNode
  description: string | null
  /** The full About, already rendered. */
  about: ReactNode
  href: string | null
  siteLabel: string
  dialogLinkLabel: string
  /** Accessible name of the card button. */
  openLabel: string
  closeLabel: string
  /** Accessible name of the card's site link. */
  siteAriaLabel: string
}) {
  const [open, setOpen] = useState(false)
  const titleId = useId()
  const cardLink = href && siteLabel.trim() ? href : null
  const dialogLink = href && dialogLinkLabel.trim() ? href : null

  return (
    <div
      className={cx(
        'group relative flex h-full min-h-40 w-full min-w-0 flex-col rounded-sm bg-white inset-ring inset-ring-border',
        MOTION,
        H.card,
      )}
    >
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={openLabel}
        onClick={() => setOpen(true)}
        className="absolute inset-0 z-0 cursor-pointer rounded-sm"
      />
      {/* The logo: in the flow below the header breakpoint, a centred layer under the details from it. */}
      <span aria-hidden="true" className={cx('pointer-events-none flex items-center px-6 pt-6', H.logo, MOTION)}>
        {logo}
      </span>
      <span
        aria-hidden="true"
        className={cx('pointer-events-none flex flex-1 flex-col gap-3 px-6 pt-4 pb-6', H.details, MOTION)}
      >
        <span className={cx('text-base leading-title font-medium wrap-anywhere text-foreground', H.name)}>{name}</span>
        {description && <span className="line-clamp-3 text-caption text-pretty text-grey">{description}</span>}
      </span>
      {cardLink && (
        <a
          href={cardLink}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={siteAriaLabel}
          className={cx(
            'invisible absolute bottom-6 left-6 z-10 hidden opacity-0 transition-reveal',
            SITE_LINK,
            H.site,
          )}
        >
          {siteLabel}
          <Icon name="chevron-right" />
        </a>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        labelledBy={titleId}
        closeLabel={closeLabel}
        variant="panel"
        width="wide"
      >
        <div className="grid md:grid-cols-roundup">
          <div className="flex min-h-40 min-w-0 items-center justify-center bg-surface-subtle px-6 py-8 md:min-h-80 md:px-10 md:py-12">
            {dialogLogo}
          </div>
          <div className="flex min-w-0 flex-col gap-6 p-6 md:p-10">
            <h2 id={titleId} className="text-title-lg font-medium text-balance wrap-anywhere text-foreground md:pr-10">
              {name}
            </h2>
            {about ? (
              <div className="max-w-160 text-foreground">{about}</div>
            ) : (
              description && <p className="max-w-160 text-base leading-copy text-pretty text-foreground">{description}</p>
            )}
            {dialogLink && (
              <a
                href={dialogLink}
                target="_blank"
                rel="noopener noreferrer"
                className={cx('mt-auto inline-flex min-h-11 self-start', SITE_LINK)}
              >
                {dialogLinkLabel}
                <Icon name="chevron-right" />
              </a>
            )}
          </div>
        </div>
      </Dialog>
    </div>
  )
}
