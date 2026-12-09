'use client'

import { useEffect, useId, useRef, useState, type PointerEvent } from 'react'

import { Container } from '@/components/ui/Container'
import { cx } from '@/components/ui/cx'
import { Icon } from '@/components/ui/Icon'

import { HEADER_DESKTOP_QUERY, useHeaderState } from './HeaderState.client'
import type { HeaderBrand } from './types'

/**
 * The round button next to the publication header's logo: a full-width panel under the header with the group's other
 * sites as tiles (logo and domain), each linking to its home page. Tiles sit side by side from md, stacked below.
 *
 * Disclosure pattern, as `NavDropdown`: a button with `aria-expanded` controls a plain list of links. From the header
 * breakpoint a mouse opens it on hover; a click toggles it and a click on a hover-opened panel pins it. Escape closes
 * and returns focus to the button; focus leaving or a press outside closes. Opening it closes search and the menu.
 * Nothing between it and the header is positioned, so the panel is placed against the header.
 *
 * The hover area runs the header's full height and the panel starts right at its bottom edge, drawing the header's
 * bottom rule as its own top border, so moving down from the button reaches the panel without leaving it.
 */
export function BrandSwitcher({ brands }: { brands: HeaderBrand[] }) {
  const [open, setOpen] = useState(false)
  // How the panel was opened, so a click right after a hover-open pins it instead of closing it.
  const openedBy = useRef<'hover' | 'click' | null>(null)
  const { setMenuOpen, setSearchOpen } = useHeaderState()
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) {
      return
    }

    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    document.addEventListener('pointerdown', onPointerDown)

    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  if (brands.length === 0) {
    return null
  }

  const show = (by: 'hover' | 'click') => {
    openedBy.current = by
    setMenuOpen(false)
    setSearchOpen(false)
    setOpen(true)
  }

  // Touch and pen get no hover, and below the header breakpoint neither does a mouse.
  const canHover = (event: PointerEvent) =>
    event.pointerType === 'mouse' && window.matchMedia(HEADER_DESKTOP_QUERY).matches

  const close = () => setOpen(false)

  return (
    <div
      ref={root}
      className="flex items-center self-stretch"
      onPointerEnter={(event) => {
        if (canHover(event) && !open) {
          show('hover')
        }
      }}
      onPointerLeave={(event) => {
        if (canHover(event) && openedBy.current === 'hover') {
          close()
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          close()
          button.current?.focus()
        }
      }}
      onBlur={(event) => {
        if (!root.current?.contains(event.relatedTarget as Node | null)) {
          close()
        }
      }}
    >
      <button
        ref={button}
        type="button"
        // Screen-reader-only name: the button shows only a chevron.
        aria-label="Our other publications"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          if (open && openedBy.current === 'hover') {
            openedBy.current = 'click'
          } else if (open) {
            close()
          } else {
            show('click')
          }
        }}
        // 32px circle, with a 44px touch target drawn by the pseudo-element.
        className={cx(
          'relative flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border text-foreground transition-colors duration-180 ease-smooth before:absolute before:-inset-1.5 hover:border-foreground/30',
          open ? 'border-foreground/30 bg-surface-hover' : 'border-border',
        )}
      >
        <Icon
          name="dropdown-chevron"
          className={cx('transition-transform duration-180 ease-smooth', open && 'rotate-180')}
        />
      </button>
      <div
        id={panelId}
        className={cx(
          'absolute inset-x-0 top-full z-10 border-y border-border bg-white shadow-dropdown transition-reveal duration-180 ease-smooth',
          open ? 'visible translate-y-0 opacity-100' : 'invisible -translate-y-1.5 opacity-0',
        )}
      >
        <Container className="header:px-16">
          <ul className="grid gap-3 py-4 md:grid-cols-3 md:gap-6 md:py-8">
            {brands.map((brand) => (
              <li key={brand.key} className="flex">
                <a
                  href={brand.href}
                  onClick={close}
                  className="group/tile flex flex-1 flex-col items-start gap-3 rounded-sm border border-border p-4 transition-colors duration-180 ease-smooth hover:border-foreground/20 hover:bg-surface-hover md:gap-4 md:p-6"
                >
                  {/* An SVG from the CMS, served as is, as the header logo. Its alt is the brand title. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={brand.logo.src}
                    width={brand.logo.width}
                    height={brand.logo.height}
                    alt={brand.logo.alt}
                    className="block h-7 w-auto md:h-8"
                  />
                  {brand.domain && (
                    <span className="flex items-center gap-2 text-sm leading-none text-grey transition-colors duration-180 ease-smooth group-hover/tile:text-foreground">
                      {brand.domain}
                      <Icon
                        name="row-chevron"
                        className="transition-transform duration-180 ease-smooth group-hover/tile:translate-x-1"
                      />
                    </span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </Container>
      </div>
    </div>
  )
}
