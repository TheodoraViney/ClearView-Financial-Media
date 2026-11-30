'use client'

import { useEffect, useState, type ReactNode } from 'react'

/**
 * Renders its children once the page has loaded and the browser is idle, so the code they fetch does not compete with
 * the first paint for bandwidth. For work no visitor waits for, such as Sanity Live on the live site: its client
 * chunk loads a moment later and cache expiry is triggered as before.
 */
export function AfterLoad({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    // Safari has no requestIdleCallback.
    const hasIdle = typeof window.requestIdleCallback === 'function'
    let idle: number | undefined
    const show = () => {
      idle = hasIdle
        ? window.requestIdleCallback(() => setReady(true), { timeout: 2000 })
        : window.setTimeout(() => setReady(true), 200)
    }

    if (document.readyState === 'complete') {
      show()
    } else {
      window.addEventListener('load', show, { once: true })
    }

    return () => {
      window.removeEventListener('load', show)

      if (idle !== undefined) {
        if (hasIdle) {
          window.cancelIdleCallback(idle)
        } else {
          window.clearTimeout(idle)
        }
      }
    }
  }, [])

  return ready ? children : null
}
