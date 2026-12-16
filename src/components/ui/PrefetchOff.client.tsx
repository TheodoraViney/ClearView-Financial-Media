'use client'

import { createContext, useContext, type ReactNode } from 'react'

const PrefetchOffContext = createContext(false)

/**
 * Turns off prefetching for every `Link` and `Form` below it. Mounted in draft mode only.
 *
 * In draft mode each Sanity Live event calls `router.refresh()`, which makes Next prefetch every visible link and
 * form again, and each of those prefetches renders its target route with all its Sanity reads uncached.
 */
export function PrefetchOff({ children }: { children: ReactNode }) {
  return <PrefetchOffContext value>{children}</PrefetchOffContext>
}

export function usePrefetchOff(): boolean {
  return useContext(PrefetchOffContext)
}
