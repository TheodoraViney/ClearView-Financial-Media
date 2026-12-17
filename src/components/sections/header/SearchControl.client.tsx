'use client'

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'

import { cx } from '@/components/ui/cx'
import Form from '@/components/ui/Form.client'
import { IconButton } from '@/components/ui/IconButton'
import { SEARCH_PATH } from '@/lib/search-page'
import { preclearSearch, searchClearanceSettled } from '@/lib/turnstile'

import { HEADER_DESKTOP_QUERY, useHeaderState } from './HeaderState.client'
import { SearchSuggestions } from './SearchSuggestions.client'
import type { SearchLabels } from './types'

// Per layout: the button and field size (ClearView shrinks to 32px from the header breakpoint)
// and the button hover (ClearView fades on desktop, everything else takes the brand tint).
const VARIANTS = {
  group: {
    slot: 'header:size-8',
    form: 'header:h-8',
    closed: 'header:w-8',
    open: 'header:w-90',
    input: 'header:text-sm',
    size: 'sm',
    hover: 'surface-fade',
    closeHover: 'fade-header',
  },
  publication: {
    slot: '',
    form: '',
    closed: '',
    open: '',
    input: '',
    size: 'md',
    hover: 'surface',
    closeHover: 'none',
  },
} as const

// The field clips overflow, so the buttons draw their keyboard focus outline inside their own box.
// The input shows no outline: its caret marks focus, as in the design.
const FOCUS_INSIDE = 'focus-visible:-outline-offset-2'

// How long a submit waits for the search pre-clearance before it goes anyway (and may meet the challenge screen).
const CLEARANCE_WAIT_MS = 2_000

/**
 * Header search: a button that opens a GET form to `/search?q=`, growing leftwards from the button.
 * Mobile: the field opens over the logo and stops before the menu button (positioned against
 * the header). From md: 360px wide, anchored to the button's slot.
 * The button submits once open; an empty submit does nothing. Escape closes and returns focus to
 * the button; a press outside or (desktop) focus leaving closes it while it is empty.
 * Suggestions show under the field from 2 characters; a press outside or focus leaving hides them
 * until the field is used again, and ArrowDown in the field moves to the first one.
 * Opening it passes the search pre-clearance in the background (src/lib/turnstile.ts), so the results page opens
 * without Cloudflare's challenge screen; a submit before that has answered waits for it, up to CLEARANCE_WAIT_MS.
 */
export function SearchControl({
  action = SEARCH_PATH,
  variant,
  placeholder,
  labels,
}: {
  /** The search page's address on the brand (brandPath): ClearView's ends in `/`. */
  action?: string
  variant: keyof typeof VARIANTS
  placeholder: string
  labels: SearchLabels
}) {
  const { searchOpen: open, setSearchOpen } = useHeaderState()
  const slot = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const inputId = useId()
  const styles = VARIANTS[variant]
  const [term, setTerm] = useState('')
  const [suggestionsHidden, setSuggestionsHidden] = useState(false)
  const [wasOpen, setWasOpen] = useState(open)
  // Set while a submit held for the pre-clearance is sent again, so it goes through.
  const cleared = useRef(false)

  // The field is cleared whenever it closes (below), so the term is too. Adjusted during render, not in an effect.
  if (open !== wasOpen) {
    setWasOpen(open)

    if (!open) {
      setTerm('')
    }
  }

  const isEmpty = () => !input.current?.value.trim()

  // Focus the field once it opens and start the pre-clearance; clear it whenever it closes (also when the menu closes it).
  useEffect(() => {
    if (open) {
      input.current?.focus()
      void preclearSearch()
    } else if (input.current) {
      input.current.value = ''
    }
  }, [open])

  useEffect(() => {
    if (!open) {
      return
    }

    const onPointerDown = (event: PointerEvent) => {
      if (slot.current?.contains(event.target as Node)) {
        return
      }

      if (isEmpty()) {
        setSearchOpen(false)
      } else {
        setSuggestionsHidden(true)
      }
    }

    document.addEventListener('pointerdown', onPointerDown)

    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open, setSearchOpen])

  const close = (returnFocus: boolean) => {
    setSearchOpen(false)

    if (returnFocus) {
      button.current?.focus()
    }
  }

  const showSuggestions = () => setSuggestionsHidden(false)

  const onFieldKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      const first = slot.current?.querySelector<HTMLAnchorElement>('[data-search-suggestions] a')

      if (first) {
        event.preventDefault()
        first.focus()
      }
    }
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const resent = cleared.current

    cleared.current = false

    if (isEmpty()) {
      event.preventDefault()

      return
    }

    if (resent || searchClearanceSettled()) {
      return
    }

    event.preventDefault()

    const form = event.currentTarget
    const wait = new Promise<void>((resolve) => window.setTimeout(resolve, CLEARANCE_WAIT_MS))

    void Promise.race([preclearSearch(), wait]).then(() => {
      cleared.current = true
      form.requestSubmit()
    })
  }

  return (
    // Below md the slot is not positioned, so the field and the suggestions are placed against the header.
    // Escape and focus leaving are handled on the slot, which holds both the form and the suggestions.
    <div
      ref={slot}
      className={cx('size-11 shrink-0 md:relative', styles.slot)}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation()
          close(true)
        }
      }}
      onBlur={(event) => {
        if (slot.current?.contains(event.relatedTarget as Node | null)) {
          return
        }

        if (isEmpty() && window.matchMedia(HEADER_DESKTOP_QUERY).matches) {
          close(false)
        } else {
          setSuggestionsHidden(true)
        }
      }}
    >
      <Form
        action={action}
        prefetch={false}
        role="search"
        aria-label="Site search"
        onSubmit={onSubmit}
        className={cx(
          'absolute top-1.5 right-17 z-10 flex h-11 items-center overflow-hidden rounded-sm bg-white inset-ring transition-search md:top-0 md:right-0',
          styles.form,
          open
            ? cx('w-search-mobile inset-ring-accent-subtle md:w-90', styles.open)
            : cx('w-11 inset-ring-transparent md:w-11', styles.closed),
        )}
      >
        <IconButton
          ref={button}
          icon="search"
          type={open ? 'submit' : 'button'}
          label={open ? 'Submit search' : 'Open search'}
          expanded={open}
          controls={inputId}
          size={styles.size}
          variant={styles.hover}
          motion="header"
          className={FOCUS_INSIDE}
          onClick={(event) => {
            if (!open) {
              event.preventDefault()
              setSearchOpen(true)
            }
          }}
        />
        <input
          ref={input}
          id={inputId}
          name="q"
          type="search"
          aria-label="Search"
          // No browser history popup over the field, and no autocorrect on queries
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder={placeholder}
          onChange={(event) => {
            setTerm(event.target.value)
            showSuggestions()
          }}
          onFocus={showSuggestions}
          onKeyDown={onFieldKeyDown}
          tabIndex={open ? 0 : -1}
          className={cx(
            'h-full min-w-0 flex-1 appearance-none bg-transparent pr-1 text-base leading-none text-foreground outline-none duration-200 ease-out placeholder:text-foreground/50 search-cancel-none',
            styles.input,
            // Opening shows it at once so it can take focus; closing keeps it visible until the fade ends.
            open ? 'visible opacity-100 transition-opacity' : 'invisible opacity-0 transition-reveal',
          )}
        />
        <IconButton
          icon="close"
          label="Close search"
          size={styles.size}
          variant={styles.closeHover}
          motion="header"
          tabIndex={open ? 0 : -1}
          className={cx(FOCUS_INSIDE, open ? 'visible opacity-100' : 'invisible opacity-0')}
          onClick={() => close(true)}
        />
      </Form>
      <SearchSuggestions term={term} labels={labels} hidden={!open || suggestionsHidden} onNavigate={() => close(false)} />
    </div>
  )
}
