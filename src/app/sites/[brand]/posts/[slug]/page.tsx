import type { Metadata } from 'next'
import { draftMode } from 'next/headers'
import { stegaClean } from 'next-sanity'
import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'

import {
  articlePageDocumentId,
  isBrandKey,
  isEditorialBrandKey,
  mostReadDocumentId,
  type EditorialBrandKey,
} from '@/brands'
import { PreviewLoading } from '@/components/ui/PreviewLoading'
import { ArticleBody } from '@/components/sections/article/ArticleBody'
import { ArticlePage } from '@/components/sections/article/ArticlePage'
import { ArticleViewEvent } from '@/components/ui/AnalyticsEvents.client'
import { JsonLd } from '@/components/ui/JsonLd'
import { jsonLdGraph } from '@/lib/json-ld'
import { fromPost, toEmbedConsentCopy } from '@/sanity/article-view'
import { fetchAdUnits } from '@/sanity/brand-title'
import { breadcrumbList, newsArticle } from '@/sanity/json-ld'
import {
  cachedSanity,
  getDynamicFetchOptions,
  type DynamicFetchOptions,
} from '@/sanity/live'
import { previewMostViewedSlugs } from '@/lib/ga4-most-viewed'
import { autoFillParams, mostReadAutoFill, toAutoFill } from '@/sanity/most-read'
import { fetchPostIndex, recommendedFill, toPostIndex } from '@/sanity/post-index'
import {
  ARTICLE_PAGE_QUERY,
  MOST_READ_QUERY,
  POST_PAGE_DRAFT_QUERY,
  POST_QUERY,
  POST_SLUG_ANY_CASE_QUERY,
  RECENT_POST_SLUGS_QUERY,
} from '@/sanity/queries'
import { canonicalUrl, pageMetadata, recordShareImage, SEO_FETCH } from '@/sanity/seo'
import { PLACEHOLDER_SLUG, prerendersContent, withPlaceholder } from '@/sanity/static-params'

// A slug of another brand, or of no post, ends in notFound() inside the page. Instant-navigation validation (dev
// only) then reports the page segment as "prevented from rendering". The 404 is intended, so the route opts out of
// that validation. Build-time prerendering of the generateStaticParams slugs is unaffected: `instant` only sets
// validation, and the archive route's `false` has a different reason (it renders per request on purpose).
export const instant = false

export async function generateStaticParams({
  params,
}: {
  params: { brand: string }
}) {
  const { brand } = params

  // Preview builds render every path on its first visit instead.
  if (!isBrandKey(brand) || !prerendersContent()) {
    return withPlaceholder([])
  }

  const { data } = await cachedSanity({
    query: RECENT_POST_SLUGS_QUERY,
    params: { brand },
    perspective: 'published',
    stega: false,
  })

  return withPlaceholder(
    (data ?? []).flatMap(({ slug }) => (slug ? [{ slug }] : [])),
  )
}

// A post on several brands renders on each of their hosts; its canonical is on its first brand.
export async function generateMetadata({ params }: { params: Promise<{ brand: string; slug: string }> }): Promise<Metadata> {
  const { brand, slug } = await params

  if (!isEditorialBrandKey(brand) || slug === PLACEHOLDER_SLUG) {
    return {}
  }

  const { data: post } = await cachedSanity({ query: POST_QUERY, params: { brand, slug }, ...SEO_FETCH })

  if (!post?.slug) {
    return {}
  }

  return pageMetadata({
    brand,
    canonicalBrand: canonicalBrand(post.brands, brand),
    path: postPath(post.slug),
    seo: post.seo,
    title: post.title,
    description: post.excerpt,
    images: [post.image],
    article: {
      publishedTime: post.publishedAt,
      modifiedTime: post._updatedAt,
      section: post.category?.title,
      authors: [post.author?.name],
    },
  })
}

/** A post's canonical brand: its first brand, else the host's. */
function canonicalBrand(brands: string[] | null | undefined, brand: EditorialBrandKey): EditorialBrandKey {
  const first = stegaClean(brands?.[0])

  return first && isEditorialBrandKey(first) ? first : brand
}

const postPath = (slug: string) => `/posts/${encodeURIComponent(stegaClean(slug))}`

export default async function PostPage({
  params,
}: {
  params: Promise<{ brand: string; slug: string }>
}) {
  const { brand, slug } = await params

  // Posts belong to the editorial brands only; ClearView has none.
  if (!isEditorialBrandKey(brand) || slug === PLACEHOLDER_SLUG) {
    notFound()
  }

  const { isEnabled: isDraftMode } = await draftMode()

  if (isDraftMode) {
    return (
      <Suspense fallback={<PreviewLoading />}>
        <DynamicPost brand={brand} slug={slug} />
      </Suspense>
    )
  }

  return (
    <CachedPost
      brand={brand}
      slug={slug}
      perspective="published"
      stega={false}
      live
    />
  )
}

async function DynamicPost({ brand, slug }: { brand: EditorialBrandKey; slug: string }) {
  const { perspective, variant, stega } = await getDynamicFetchOptions()

  return (
    <CachedPost
      brand={brand}
      slug={slug}
      perspective={perspective}
      variant={variant}
      stega={stega}
    />
  )
}

// A post's address must match its slug exactly. An address that differs only in letter case, such as a slug typed with
// capitals and a link lowercased on the way, redirects to the stored slug. The redirect is temporary, so a browser does
// not keep it after the slug is corrected. Only plain slug characters are looked up: anything else is not a post.
async function slugInOtherCase({
  brand,
  slug,
  perspective,
  variant,
}: { brand: EditorialBrandKey; slug: string } & Pick<DynamicFetchOptions, 'perspective' | 'variant'>) {
  if (!/^[\w-]+$/.test(slug)) {
    return null
  }

  const { data } = await cachedSanity({
    query: POST_SLUG_ANY_CASE_QUERY,
    params: { brand, slug: slug.toLowerCase() },
    perspective,
    variant,
    stega: false,
  })

  return data && data !== slug ? data : null
}

// The reader's reads, each its own cache entry with its own tags.
async function publishedPostData({
  brand,
  slug,
  perspective,
  variant,
  stega,
}: { brand: EditorialBrandKey; slug: string } & DynamicFetchOptions) {
  // The post index is the brand's one shared entry for Recommended's fill: the post's own entry (POST_QUERY) carries
  // only the tags of its documents, so another post's publish leaves it cached.
  const [{ data: post }, { data: mostRead }, mostReadFill, { data: copy }, index] = await Promise.all([
    cachedSanity({
      query: POST_QUERY,
      params: { brand, slug },
      perspective,
      variant,
      stega,
    }),
    cachedSanity({
      query: MOST_READ_QUERY,
      params: { brand, id: mostReadDocumentId(brand) },
      perspective,
      variant,
      stega,
    }),
    mostReadAutoFill({ brand, slug, perspective, variant, stega }),
    cachedSanity({
      query: ARTICLE_PAGE_QUERY,
      params: { id: articlePageDocumentId(brand) },
      perspective,
      variant,
      stega,
    }),
    fetchPostIndex(brand, { perspective, variant, stega }),
  ])

  return { post, mostRead, mostReadFill, copy, index }
}

// Draft mode caches nothing and re-renders on every Live event, so the same reads go in one query
// (POST_PAGE_DRAFT_QUERY), with GA's ranking from the preview copy.
async function draftPostData({ brand, slug, ...options }: { brand: EditorialBrandKey; slug: string } & DynamicFetchOptions) {
  const slugs = await previewMostViewedSlugs([brand])
  const { data } = await cachedSanity({
    query: POST_PAGE_DRAFT_QUERY,
    params: {
      brand,
      slug,
      articlePageId: articlePageDocumentId(brand),
      mostReadId: mostReadDocumentId(brand),
      ...autoFillParams(slugs),
    },
    ...options,
  })

  return {
    post: data.post,
    mostRead: data.mostRead,
    mostReadFill: toAutoFill(slugs, data.mostReadViewed, data.mostReadLatest, slug),
    copy: data.copy,
    index: toPostIndex(data.index),
  }
}

async function CachedPost({
  brand,
  slug,
  perspective,
  variant,
  stega,
  live = false,
}: { brand: EditorialBrandKey; slug: string; live?: boolean } & DynamicFetchOptions) {
  const isPublished = perspective === 'published' && !stega
  const [{ post, mostRead, mostReadFill, copy, index }, ads] = await Promise.all([
    (isPublished ? publishedPostData : draftPostData)({ brand, slug, perspective, variant, stega }),
    fetchAdUnits(brand, 'other', { perspective, variant, stega }),
  ])

  if (!post) {
    const stored = await slugInOtherCase({ brand, slug, perspective, variant })

    if (stored) {
      redirect(postPath(stored))
    }

    notFound()
  }

  const article = fromPost({
    post,
    recommendedFill: recommendedFill(index, brand, post),
    mostRead,
    mostReadFill,
    copy,
    ads,
    brand,
    body: (
      <ArticleBody
        value={post.content}
        after={post.contentAfter}
        banner={ads.article}
        embedCopy={toEmbedConsentCopy(copy)}
      />
    ),
  })

  // The article as structured data: NewsArticle published by its canonical brand, and the visible trail (Home, the
  // category) ending at the article on this host.
  const publisher = canonicalBrand(post.brands, brand)
  const url = post.slug ? canonicalUrl({ brand: publisher, path: postPath(post.slug), seo: post.seo }) : null
  const jsonLd = url
    ? jsonLdGraph([
        await newsArticle({
          url,
          publisher,
          title: post.title,
          seoDescription: post.seo?.description,
          excerpt: post.excerpt,
          image: recordShareImage(post.seo, [post.image]),
          publishedAt: post.publishedAt,
          updatedAt: post._updatedAt,
          section: post.category?.title,
          author: post.author ? { name: post.author.name, jobTitle: post.author.jobTitle, photo: post.author.photo } : null,
        }),
        breadcrumbList(
          brand,
          [{ label: article.copy.breadcrumbHomeLabel, href: '/' }, ...(article.category ? [article.category] : []), { label: post.title }],
          article.shareUrl,
        ),
      ])
    : null

  // `article_view` on the live site only: a preview is not a read.
  return (
    <>
      <JsonLd data={jsonLd} />
      <ArticlePage article={article} />
      {live && <ArticleViewEvent source="cms" id={post._id} />}
    </>
  )
}
