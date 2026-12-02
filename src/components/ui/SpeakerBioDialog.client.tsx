'use client'

import { stegaClean } from '@sanity/client/stega'
import { useId, useState, type ReactNode } from 'react'

import { Avatar } from './Avatar'
import { Dialog } from './Dialog.client'
import type { MediaImage } from './Media'
import { BIO_NAME_BUTTON } from './bio-name'

type BioProps = {
  name: string
  role?: string | null
  organisation?: string | null
  photo?: MediaImage | null
  bio: ReactNode
  /** Accessible name of the opening button, e.g. "Open biography: Jane Doe". */
  openLabel: string
  /** Accessible name of the × button. */
  closeLabel: string
}

/**
 * A button that opens a person's biography in `Dialog variant="panel"` (shared-shell speaker-card `bio-display="modal"`).
 * `children` is the button's visible content and `className` its look: the speaker card name, an agenda speaker's
 * name, a research contributor chip. The dialog's header: the portrait (80 / 112 from md) beside the name (h2 20/24
 * 500), role (16/22.4 grey) and organisation (16/22.4 dark), 16 / 24 apart from md; the biography 32 below it, at most
 * 640 wide. The card is padded 24 / 40 from md. Closing returns focus to the button (the dialog returns focus to the
 * element focused before).
 */
export function BioDialogButton({
  name,
  role,
  organisation,
  photo,
  bio,
  openLabel,
  closeLabel,
  className,
  children,
}: BioProps & { className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const titleId = useId()

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={stegaClean(openLabel)}
        onClick={() => setOpen(true)}
        className={className}
      >
        {children}
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        labelledBy={titleId}
        closeLabel={closeLabel}
        variant="panel"
      >
        <div className="flex flex-col gap-8 p-6 md:p-10">
          <div className="flex min-w-0 items-center gap-4 pr-10 md:gap-6">
            <Avatar name={name} image={photo} size="xl" />
            <div className="flex min-w-0 flex-col gap-2">
              <h2 id={titleId} className="text-title-lg font-medium text-balance wrap-anywhere text-foreground">
                {name}
              </h2>
              {role && <p className="text-base leading-copy text-pretty text-grey">{role}</p>}
              {organisation && <p className="text-base leading-copy text-pretty text-foreground">{organisation}</p>}
            </div>
          </div>
          <div className="max-w-160 text-foreground">{bio}</div>
        </div>
      </Dialog>
    </>
  )
}

/**
 * The speaker card's name as a biography button. `nameAs` is the name's heading level on the card.
 */
export function SpeakerBioDialog({ nameAs: Name, ...props }: BioProps & { nameAs: 'h3' | 'h4' }) {
  return (
    <Name className="text-base leading-title font-medium wrap-anywhere">
      <BioDialogButton {...props} className={BIO_NAME_BUTTON}>
        {props.name}
      </BioDialogButton>
    </Name>
  )
}
