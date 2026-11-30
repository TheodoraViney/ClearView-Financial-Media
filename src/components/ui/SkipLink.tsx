const TARGET_ID = 'content'

/**
 * "Skip to content" (WCAG 2.4.1): the first tab stop on every page, hidden until focused, then shown above the sticky
 * header. It jumps to SkipTarget, which the brand shell places between the header and the page.
 */
export function SkipLink() {
  return (
    <a
      href={`#${TARGET_ID}`}
      // `not-sr-only` resets padding, so the padding is set on focus after it.
      className="sr-only rounded-sm bg-white text-base font-medium text-foreground focus:not-sr-only focus:fixed focus:px-4 focus:py-3 focus:top-2 focus:left-2 focus:z-50 focus:outline-2 focus:outline-offset-2 focus:outline-focus"
    >
      Skip to content
    </a>
  )
}

// Focusable from the link only. The scroll margin keeps the page's start clear of the sticky header.
export function SkipTarget() {
  return <div id={TARGET_ID} tabIndex={-1} className="scroll-mt-header outline-none" />
}
