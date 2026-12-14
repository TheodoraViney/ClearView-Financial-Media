'use client'

import { useEffect } from 'react'

import { preclearSearch } from '@/lib/turnstile'

/**
 * Passes the search pre-clearance (src/lib/turnstile.ts) each time results show, at most once every few minutes, so
 * the filters, pagination and a new search open without Cloudflare's challenge screen. Renders nothing.
 */
export function SearchClearance({ href }: { href: string }) {
  useEffect(() => {
    void preclearSearch()
  }, [href])

  return null
}
