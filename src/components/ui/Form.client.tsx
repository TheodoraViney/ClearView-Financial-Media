'use client'

import NextForm from 'next/form'
import type { ComponentProps } from 'react'

import { usePrefetchOff } from './PrefetchOff.client'

/** `next/form` that does not prefetch in draft mode (see PrefetchOff). Use it for every GET form. */
export default function Form({ prefetch, ...props }: ComponentProps<typeof NextForm>) {
  const prefetchOff = usePrefetchOff()

  return <NextForm {...props} prefetch={prefetchOff ? false : prefetch} />
}
