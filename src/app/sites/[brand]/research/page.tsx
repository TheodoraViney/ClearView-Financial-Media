import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { isEditorialBrandKey } from '@/brands'
import type { RawSearchParams } from '@/lib/categories'
import { ArticleListingRoute, articleListingMetadata } from '@/sanity/article-listing-route'

// The Research page (the research articles list) of an editorial brand, `page-research-{brand}`, rendered by the shared
// articles list loader (src/sanity/article-listing-route.tsx) like Categories. Its Articles list block is set to
// research articles only. It takes precedence over [slug] for the page document with the slug "research"; a 404 until
// that document exists. A blocking route, as Categories, for the same reasons.
export const instant = false

type Props = {
  params: Promise<{ brand: string }>
  searchParams: Promise<RawSearchParams>
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { brand } = await params

  if (!isEditorialBrandKey(brand)) {
    return {}
  }

  return articleListingMetadata({ brand, page: 'research', searchParams: await searchParams })
}

export default async function ResearchRoute({ params, searchParams }: Props) {
  const { brand } = await params

  // Posts belong to the editorial brands only; ClearView has no list.
  if (!isEditorialBrandKey(brand)) {
    notFound()
  }

  return <ArticleListingRoute brand={brand} page="research" searchParams={await searchParams} />
}
