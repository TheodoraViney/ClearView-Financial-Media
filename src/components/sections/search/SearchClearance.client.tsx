'use client'

import { useEffect } from 'react'

import { preclearSearch, SEARCH_CLEARANCE_MS } from '@/lib/turnstile'

/**
 * Keeps the search pre-clearance (src/lib/turnstile.ts) fresh while the results page is open and visible, so the
 * filters, pagination and a new search open without Cloudflare's challenge screen. Renders nothing.
 */
export function SearchClearance() {
  useEffect(() => {
    let timer: number | undefined

    const refresh = () => {
      window.clearInterval(timer)

      if (document.visibilityState === 'visible') {
        void preclearSearch()
        timer = window.setInterval(() => void preclearSearch(), SEARCH_CLEARANCE_MS)
      }
    }

    refresh()
    document.addEventListener('visibilitychange', refresh)

    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  return null
}
