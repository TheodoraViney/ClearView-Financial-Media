'use client'

import NextLink from 'next/link'
import type { ComponentProps } from 'react'

import { usePrefetchOff } from './PrefetchOff.client'

/** `next/link` that does not prefetch in draft mode (see PrefetchOff). Use it for every internal link. */
export default function Link({ prefetch, ...props }: ComponentProps<typeof NextLink>) {
  const prefetchOff = usePrefetchOff()

  return <NextLink {...props} prefetch={prefetchOff ? false : prefetch} />
}
