'use client'

import { createContext, use, useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'

import { cx } from './cx'
import { IconButton } from './IconButton'

const InPageDialogsContext = createContext(false)

/**
 * Draft mode only (the brand layout mounts it around the draft shell, never on the live site). `showModal()` puts the
 * dialog in the browser top layer, above Sanity's click-to-edit overlays, so nothing inside it could be edited from
 * Presentation. Inside this provider a dialog opens with `show()` instead, stays in the page under the overlays
 * (z-50, above the sticky header's z-40, far below Sanity's), and does itself what the top layer did: Escape and the
 * Tab trap. Same markup and look otherwise.
 */
export function InPageDialogs({ children }: { children: ReactNode }) {
  return <InPageDialogsContext value>{children}</InPageDialogsContext>
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** In-page dialog only: Escape closes, Tab and Shift+Tab wrap inside the dialog. */
function handleInPageKeys(event: KeyboardEvent<HTMLDialogElement>, onClose: () => void) {
  if (event.key === 'Escape') {
    event.preventDefault()
    onClose()
    return
  }

  if (event.key !== 'Tab') {
    return
  }

  const stops = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.getClientRects().length > 0 && !element.closest('[aria-hidden="true"]'),
  )
  const first = stops[0]
  const last = stops.at(-1)
  const active = document.activeElement

  if (!first || !last) {
    return
  }

  if (event.shiftKey && (active === first || !event.currentTarget.contains(active) || active === event.currentTarget)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (active === last || !event.currentTarget.contains(active))) {
    event.preventDefault()
    first.focus()
  }
}

/**
 * A modal dialog on the native `<dialog>` with `showModal()`: top layer, the page behind inert (focus stays inside),
 * Escape through the `cancel` event. The dialog element itself is the overlay (foreground/48, padding 16 / 32 from
 * md) and scrolls; the card (max 520, padding 24 / 32 from md) is centred and moves to the top when taller than the
 * viewport. Closes with ×, Escape and a press on the overlay. On open it focuses the element marked `data-autofocus`
 * (else the first focusable one) and locks the page scroll; on close it returns focus to `returnFocus`, else to the
 * element focused before. No animation, as in the design. Inside `InPageDialogs` (draft mode) it opens with `show()`.
 *
 * `variant="media"` is a lightbox (awards programme highlight video): a darker overlay (foreground/72, padding 16 / 40
 * from md), no card; a column up to 960 wide, centred, with a row of `title` (white text, the caller gives it the
 * `labelledBy` id) and a white round × above the children (the player). Same behaviour otherwise.
 *
 * `variant="panel"` (shared-shell speaker-card `bio-display="modal"`): the `media` overlay (foreground/72, padding 16 /
 * 40 from md) around a white card up to 720 wide and at most the overlay's height, shadow `modal`; its content scrolls
 * inside the card and the caller pads it. A white round × sits over the card's top right corner (8 / 16 from md). It
 * fades in and rises 8px over 180ms ease-out (`@starting-style`; none with reduced motion). `width="wide"` makes the card
 * up to 960 wide (shared-shell event-partner-card `action="modal"`: the sponsor pop-up).
 */
export function Dialog({
  open,
  onClose,
  labelledBy,
  describedBy,
  closeLabel,
  returnFocus,
  variant = 'card',
  width = 'default',
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  // Ids of the title and description inside the card.
  labelledBy: string
  describedBy?: string
  // Accessible name of the × button.
  closeLabel: string
  returnFocus?: HTMLElement | null
  variant?: 'card' | 'media' | 'panel'
  /** `panel` only: `default` up to 720 wide, `wide` up to 960. */
  width?: 'default' | 'wide'
  /** `media` only: the text beside the × button. */
  title?: ReactNode
  children: ReactNode
}) {
  const inPage = use(InPageDialogsContext)
  const dialog = useRef<HTMLDialogElement>(null)
  const pressStartedOnOverlay = useRef(false)
  // The latest callbacks, read from the effects without re-running them.
  const latest = useRef({ onClose, returnFocus })

  useEffect(() => {
    latest.current = { onClose, returnFocus }
  })

  useEffect(() => {
    const element = dialog.current

    if (!element || !open) {
      return
    }

    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const root = document.documentElement
    // Hiding the scrollbar would shift the page by its width; keep its gutter instead.
    const hasScrollbar = window.innerWidth > root.clientWidth
    const { overflow, scrollbarGutter } = root.style

    root.style.overflow = 'hidden'

    if (hasScrollbar) {
      root.style.scrollbarGutter = 'stable'
    }

    if (!element.open) {
      if (inPage) {
        element.show()
      } else {
        element.showModal()
      }
    }

    element.querySelector<HTMLElement>('[data-autofocus]')?.focus()

    return () => {
      root.style.overflow = overflow
      root.style.scrollbarGutter = scrollbarGutter

      if (element.open) {
        element.close()
      }

      const target = latest.current.returnFocus ?? previous

      if (target?.isConnected) {
        target.focus()
      }
    }
  }, [open, inPage])

  return (
    <dialog
      ref={dialog}
      // The scrolling overlay is not a stop of its own: Tab moves between the card's controls only, and the overlay
      // shows no ring when a press focuses it. The keyboard still scrolls it once focus is inside.
      tabIndex={-1}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      // In page (draft mode) the browser no longer marks it modal, so say it.
      aria-modal={inPage || undefined}
      onKeyDown={inPage ? (event) => handleInPageKeys(event, latest.current.onClose) : undefined}
      // Escape: keep the element open until the state closes it, so both stay in step.
      onCancel={(event) => {
        event.preventDefault()
        latest.current.onClose()
      }}
      // Closed by the browser anyway (a repeated Escape can skip `cancel`): follow it. The event is queued, so the
      // element may be open again by then (effect re-run): then it is stale.
      onClose={(event) => {
        if (open && !event.currentTarget.open) {
          latest.current.onClose()
        }
      }}
      // Only a press that starts and ends on the overlay closes, so a text selection dragged out of the card does not.
      onPointerDown={(event) => {
        pressStartedOnOverlay.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        if (pressStartedOnOverlay.current && event.target === event.currentTarget) {
          latest.current.onClose()
        }

        pressStartedOnOverlay.current = false
      }}
      className={cx(
        'fixed inset-0 m-0 size-full max-h-none max-w-none items-start overflow-y-auto overscroll-contain border-0 p-4 text-foreground outline-none backdrop:bg-transparent open:flex',
        variant === 'card' ? 'bg-foreground/48 md:p-8' : 'bg-foreground/72 md:p-10',
        variant === 'panel' && 'transition-opacity duration-180 ease-out starting:opacity-0',
        inPage && 'z-50',
      )}
    >
      {variant === 'media' ? (
        <div className="m-auto flex w-full max-w-240 flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            {title}
            <IconButton
              icon="close"
              label={closeLabel}
              variant="inverse"
              motion="out"
              onClick={onClose}
              className="-my-1.5 -mr-2.5"
            />
          </div>
          {children}
        </div>
      ) : variant === 'panel' ? (
        <div
          className={cx(
            'relative m-auto flex max-h-full w-full flex-col overflow-hidden rounded-sm bg-white shadow-modal transition duration-180 ease-out starting:translate-y-2 starting:opacity-0',
            width === 'wide' ? 'max-w-240' : 'max-w-180',
          )}
        >
          <IconButton
            icon="close"
            label={closeLabel}
            variant="surface-round"
            motion="out"
            onClick={onClose}
            className="absolute top-2 right-2 z-10 md:top-4 md:right-4"
          />
          <div className="min-h-0 overflow-y-auto overscroll-contain">{children}</div>
        </div>
      ) : (
        <div className="relative m-auto flex w-full max-w-130 flex-col gap-6 rounded-sm border border-border bg-white p-6 md:p-8">
          <IconButton
            icon="close"
            label={closeLabel}
            motion="out"
            onClick={onClose}
            className="absolute top-3 right-3"
          />
          {children}
        </div>
      )}
    </dialog>
  )
}
