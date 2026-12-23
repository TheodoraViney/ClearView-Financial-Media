'use client'

import { stegaClean } from '@sanity/client/stega'
import { useEffect, useId, useState } from 'react'

import { ActionButton } from '@/components/ui/ActionButton.client'
import { cx } from '@/components/ui/cx'
import { Dialog } from '@/components/ui/Dialog.client'
import { IconButton } from '@/components/ui/IconButton'
import { Media, type MediaImage } from '@/components/ui/Media'

// The first photos shown before "Show all": three rows at three columns, four rows at two.
const INITIAL = 12

/**
 * The awards edition's event photos, no design yet: a grid of 4:3 thumbnails (2 a row, 3 once the column is 504 wide,
 * 4 from 844, gap 8 / 16 from md), the first twelve and a button that shows the rest. A thumbnail opens the
 * highlight video's lightbox (`Dialog variant="media"`) with the whole photo, a "3 / 86" counter, and white round previous / next
 * buttons that wrap around; the arrow keys do the same.
 */
export function EventPhotos({
  images,
  moreLabel,
  labels,
  className,
}: {
  images: { key: string; image: MediaImage }[]
  /** Empty: every photo is shown at once, with no button. */
  moreLabel: string
  /** Screen-reader texts; a thumbnail reads "{open}: {alt}". */
  labels: { open: string; close: string; previous: string; next: string }
  className?: string
}) {
  const [expanded, setExpanded] = useState(false)
  const [current, setCurrent] = useState<number | null>(null)
  const titleId = useId()
  const total = images.length
  const shown = expanded || !moreLabel ? images : images.slice(0, INITIAL)
  const photo = current === null ? null : images[current]
  const step = (by: number) => setCurrent((index) => (index === null ? null : (index + by + total) % total))

  const open = current !== null

  // The arrow keys move through the photos while the lightbox is open, wherever focus is inside it.
  useEffect(() => {
    if (!open) {
      return
    }

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0

      if (by) {
        event.preventDefault()
        setCurrent((index) => (index === null ? null : (index + by + total) % total))
      }
    }

    document.addEventListener('keydown', onKeyDown)

    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, total])

  return (
    <div className={cx('flex flex-col items-start gap-6', className)}>
      <ul className="grid w-full grid-cols-2 gap-2 @cards-2:grid-cols-3 @cards-3:grid-cols-4 md:gap-4">
        {shown.map(({ key, image }, index) => (
          <li key={key}>
            <button
              type="button"
              aria-label={stegaClean(image.alt ? `${labels.open}: ${image.alt}` : labels.open)}
              aria-haspopup="dialog"
              onClick={() => setCurrent(index)}
              className="group block aspect-4/3 w-full cursor-pointer overflow-hidden rounded-sm"
            >
              <Media
                image={{ ...image, alt: '' }}
                sizes="(min-width: 75rem) 220px, (min-width: 48rem) 33vw, 50vw"
                zoom
                className="size-full"
              />
            </button>
          </li>
        ))}
      </ul>

      {shown.length < total && (
        <ActionButton variant="subtle" onClick={() => setExpanded(true)}>
          {moreLabel}
        </ActionButton>
      )}

      <Dialog
        open={photo !== null}
        onClose={() => setCurrent(null)}
        labelledBy={titleId}
        closeLabel={labels.close}
        variant="media"
        title={
          <p id={titleId} className="min-w-0 text-base leading-title font-medium text-white tabular-nums">
            {current !== null && `${current + 1} / ${total}`}
          </p>
        }
      >
        {photo && (
          <div className="flex items-center gap-2 md:gap-4">
            {total > 1 && <IconButton icon="chevron-left" label={labels.previous} variant="surface-round" onClick={() => step(-1)} />}
            <div className="relative aspect-4/3 min-w-0 flex-1 overflow-hidden rounded-sm bg-foreground shadow-lightbox">
              <Media key={photo.key} image={photo.image} sizes="(min-width: 64rem) 880px, 100vw" fit="contain-center" className="size-full" />
            </div>
            {total > 1 && <IconButton icon="chevron-right" label={labels.next} variant="surface-round" onClick={() => step(1)} />}
          </div>
        )}
      </Dialog>
    </div>
  )
}
