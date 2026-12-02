'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * A filter bar's sticky shell (Categories category-controls v1.3, shared listings v1.2 listing-controls). The caller
 * makes it `sticky` under the site header; this marks it `data-stuck` while it is stuck there, so it can show its
 * shadow (`data-stuck:shadow-filter-bar`). Stuck = the page is scrolled and the bar's top has reached its sticky `top`
 * (the header height), checked once per frame on scroll and resize, as the designs' checkStuck does.
 */
export function StickyBar({
  id,
  label,
  className,
  children,
}: {
  id?: string
  label: string
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLElement>(null)
  const [stuck, setStuck] = useState(false)

  useEffect(() => {
    let frame = 0

    const check = () => {
      const bar = ref.current

      if (!bar) {
        return
      }

      const top = Number.parseFloat(getComputedStyle(bar).top) || 0

      setStuck(window.scrollY > 0 && bar.getBoundingClientRect().top <= top + 0.5)
    }
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(check)
    }

    check()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])

  return (
    <section ref={ref} id={id} aria-label={label} data-stuck={stuck ? '' : undefined} className={className}>
      {children}
    </section>
  )
}
