'use client'

import { stegaClean } from '@sanity/client/stega'
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

import { cx } from './cx'
import { Icon } from './Icon'
import { EXPAND_MOTION } from './motion'

/**
 * A long text shown cut short (`excerpt`, plain text) with a "Read more" / "Show less" toggle below it
 * (technology-demo-card): 14/14 accent, 8 apart from a 16px chevron that points down when closed and turns over to
 * point up when open (180ms ease-out); a 24 high button 4 under the text (16 with the parent's 12 gap), fading to 60%
 * on hover; its 44px target is taken back with negative margins. Toggling swaps the excerpt and `children` (the full
 * text), and the text box runs from its old height to the new one while fading in from 60% (`EXPAND_MOTION`, both
 * directions, every breakpoint; none with reduced motion). `subject` names what the toggle opens for screen readers
 * ("Read more: {subject}"). Closed on the server.
 */
export function ExpandableText({
  excerpt,
  readMoreLabel,
  showLessLabel,
  subject,
  className,
  children,
}: {
  excerpt: string
  readMoreLabel: string
  showLessLabel: string
  subject: string
  /** The look shared by the excerpt and the full text. */
  className?: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const label = open ? showLessLabel : readMoreLabel
  const box = useRef<HTMLDivElement>(null)
  // The text box height before a toggle, read on click; the layout effect animates from it once the new text is in.
  const from = useRef<number | null>(null)
  const animation = useRef<Animation | null>(null)

  useLayoutEffect(() => {
    const el = box.current
    const start = from.current
    from.current = null
    if (!el || start === null || !el.animate) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    animation.current?.cancel()
    const end = el.getBoundingClientRect().height
    if (Math.abs(end - start) < 1) return
    el.style.overflow = 'hidden'
    const run = el.animate(
      [
        { height: `${start}px`, opacity: 0.6 },
        { height: `${end}px`, opacity: 1 },
      ],
      EXPAND_MOTION,
    )
    // A cancelled run's event arrives after the next run has started: only the current run restores the overflow.
    const done = () => {
      if (animation.current !== run) return
      animation.current = null
      el.style.overflow = ''
    }
    run.onfinish = done
    run.oncancel = done
    animation.current = run
  }, [open])

  useLayoutEffect(() => () => animation.current?.cancel(), [])

  return (
    <>
      <div id={id} ref={box} className={className}>
        {open ? children : <p>{excerpt}</p>}
      </div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`${stegaClean(label)}: ${stegaClean(subject)}`}
        onClick={() => {
          // Mid-animation this is the animated height, so a second click turns back from where the text is.
          from.current = box.current?.getBoundingClientRect().height ?? null
          setOpen((value) => !value)
        }}
        className="-mt-1.5 -mb-2.5 inline-flex min-h-11 cursor-pointer items-center gap-2 self-start text-sm leading-none whitespace-nowrap text-accent transition-opacity duration-180 ease-out hover:opacity-60"
      >
        {label}
        <Icon
          name="select-chevron"
          className={cx('transition-transform duration-180 ease-out', open && 'rotate-180')}
        />
      </button>
    </>
  )
}
