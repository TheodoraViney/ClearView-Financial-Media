'use client'

import { useEffect, useState } from 'react'

import { NotFoundView, type NotFoundTexts } from './NotFoundView'

/** Where the draft-mode not-found page reads its texts (src/app/api/not-found-copy/route.ts). */
export const NOT_FOUND_COPY_PATH = '/api/not-found-copy'

/**
 * The not-found page in draft mode. Next builds a segment's not-found element on every render, shown or not, so a read
 * in it was a billed Sanity request on every Presentation refresh of every page. This shows the design texts and reads
 * the draft ones from the browser, which happens only once the page is really shown.
 *
 * `renderedAt` changes with each server render, so a Sanity Live refresh reads the texts again and an edit to the
 * "404 page" document shows while the page is open. A failed read keeps the texts already on screen.
 */
export function DraftNotFound({ renderedAt }: { renderedAt: number }) {
  const [texts, setTexts] = useState<NotFoundTexts>({})

  useEffect(() => {
    const controller = new AbortController()

    fetch(NOT_FOUND_COPY_PATH, { cache: 'no-store', signal: controller.signal })
      .then((response) => (response.ok ? (response.json() as Promise<NotFoundTexts | null>) : null))
      .then((data) => {
        if (data) {
          setTexts(data)
        }
      })
      .catch(() => {})

    return () => controller.abort()
  }, [renderedAt])

  // `||`, as the published page: an empty field shows the design text.
  return (
    <NotFoundView
      title={texts.title || undefined}
      description={texts.description || undefined}
      buttonLabel={texts.buttonLabel || undefined}
    />
  )
}
