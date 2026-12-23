import type { Metadata } from 'next'
import { draftMode } from 'next/headers'
import { stegaClean } from 'next-sanity'

import { NOT_FOUND_PAGE_ID } from '@/brands'
import { DraftNotFound } from '@/components/ui/DraftNotFound.client'
import { NotFoundView } from '@/components/ui/NotFoundView'
import { NOT_FOUND_COPY } from '@/lib/not-found-copy'
import { cachedSanity, type DynamicFetchOptions } from '@/sanity/live'
import { NOT_FOUND_PAGE_QUERY } from '@/sanity/queries'

// The page title only: the brand layout's template adds the brand name.
export async function generateMetadata(): Promise<Metadata> {
  const { data } = await cachedSanity({
    query: NOT_FOUND_PAGE_QUERY,
    params: { id: NOT_FOUND_PAGE_ID },
    perspective: 'published',
    stega: false,
  })

  return { title: stegaClean(data?.title) || NOT_FOUND_COPY.title }
}

/**
 * The not-found page of every brand (wb-g-404). Header and footer come from the brand layout; the texts come from
 * the one "404 page" document, else the design texts. The button leads to the home page of the host's brand.
 */
export default async function NotFound() {
  const { isEnabled: isDraftMode } = await draftMode()

  if (isDraftMode) {
    // No read here: Next builds this element on every render of every page, shown or not, and each draft read is a
    // billed Sanity request. The texts are read in the browser when the page is shown.
    return <DraftNotFound renderedAt={renderStamp()} />
  }

  return <CachedNotFound perspective="published" stega={false} />
}

// A new value on each draft render (never prerendered), so the shown page reads its texts again after a live refresh.
function renderStamp(): number {
  return Date.now()
}

async function CachedNotFound({ perspective, variant, stega }: DynamicFetchOptions) {
  const { data } = await cachedSanity({
    query: NOT_FOUND_PAGE_QUERY,
    params: { id: NOT_FOUND_PAGE_ID },
    perspective,
    variant,
    stega,
  })

  return (
    <NotFoundView
      title={data?.title || NOT_FOUND_COPY.title}
      description={data?.description || NOT_FOUND_COPY.description}
      buttonLabel={data?.buttonLabel || NOT_FOUND_COPY.buttonLabel}
    />
  )
}
