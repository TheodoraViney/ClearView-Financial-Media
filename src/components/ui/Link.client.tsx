'use client'

import NextLink from 'next/link'
import { useState, type ComponentProps } from 'react'

import { usePrefetchOff } from './PrefetchOff.client'

/**
 * `next/link` that prefetches on intent only. Use it for every internal link.
 *
 * Next prefetches a link as soon as it scrolls into view, and most of those requests come from crawlers that run
 * JavaScript and never follow them. Here a link stays `prefetch={false}` until the pointer enters it, it takes
 * keyboard focus or a finger touches it; from then on it has the prefetch the caller asked for (the Next default
 * when none). `prefetch={false}` and draft mode (see PrefetchOff) never prefetch, intent or not.
 */
export default function Link({
  prefetch,
  onMouseEnter,
  onFocus,
  onTouchStart,
  ...props
}: ComponentProps<typeof NextLink>) {
  const prefetchOff = usePrefetchOff()
  const [intent, setIntent] = useState(false)
  const never = prefetchOff || prefetch === false

  return (
    <NextLink
      {...props}
      prefetch={never || !intent ? false : (prefetch ?? null)}
      onMouseEnter={(event) => {
        onMouseEnter?.(event)
        if (!never) setIntent(true)
      }}
      onFocus={(event) => {
        onFocus?.(event)
        if (!never) setIntent(true)
      }}
      onTouchStart={(event) => {
        onTouchStart?.(event)
        if (!never) setIntent(true)
      }}
    />
  )
}
