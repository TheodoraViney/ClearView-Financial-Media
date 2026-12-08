import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { isEditorialBrandKey } from '@/brands'
import type { RawSearchParams } from '@/lib/categories'
import { ArticleListingRoute, articleListingMetadata } from '@/sanity/article-listing-route'

// The Categories page (the articles list) of an editorial brand, `page-categories-{brand}`, rendered by the shared
// articles list loader (src/sanity/article-listing-route.tsx). It takes precedence over [slug] for the page document
// with the slug "categories".
//
// A blocking route, like the archive article: the list depends on searchParams, so nothing of it prerenders, and
// reading them before the response streams lets a page past the end return a real 404 and the robots tag sit in the
// head.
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

  return articleListingMetadata({ brand, page: 'categories', searchParams: await searchParams })
}

export default async function CategoriesRoute({ params, searchParams }: Props) {
  const { brand } = await params

  // Posts belong to the editorial brands only; ClearView has no list.
  if (!isEditorialBrandKey(brand)) {
    notFound()
  }

  return <ArticleListingRoute brand={brand} page="categories" searchParams={await searchParams} />
}
