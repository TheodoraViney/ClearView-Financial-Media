import { stegaClean } from 'next-sanity'

import { isBrandKey } from '@/brands'
import { SponsoredContent as SponsoredContentSection } from '@/components/sections/SponsoredContent'
import { companyHref, resolveHref } from '@/lib/links'
import { toImage } from '@/sanity/image'
import type { DynamicFetchOptions } from '@/sanity/live'
import { fetchPostIndex, sponsoredPost } from '@/sanity/post-index'

import type { BlockProps } from './types'

/** `options` are the route's fetch options, for the brand's post index the latest sponsored post comes from. */
export async function SponsoredContent({
  block,
  brand,
  options,
}: BlockProps<'sponsoredContent'> & { options: DynamicFetchOptions }) {
  const post = sponsoredPost(await fetchPostIndex(brand, options), brand, block)
  const sponsor = post?.sponsor

  // No picked post and no sponsored post on this brand, or the picked one is unpublished, off this brand or no longer sponsored: nothing renders.
  if (!post || !sponsor?.title) {
    return null
  }

  const brands = (post.brands ?? []).map((key) => stegaClean(key)).filter(isBrandKey)
  // Cross-brand posts link absolutely to their own brand's domain.
  const href = resolveHref({ kind: 'internal', internal: { _type: 'post', slug: post.slug, brands } }, brand)

  if (!href) {
    return null
  }

  // The company profile under the Company Engagement page's current slug, relative on ClearView and absolute elsewhere.
  const profileHref = companyHref(post.companyEngagementSlug, sponsor.slug, brand)
  const logo = toImage(sponsor.logo)

  return (
    <SponsoredContentSection
      look={brand === 'clearview' ? 'group' : 'publication'}
      label={block.label ?? ''}
      post={{
        href,
        title: post.title ?? '',
        excerpt: post.excerpt ?? null,
        image: toImage(post.image),
      }}
      sponsor={{
        name: sponsor.title,
        // The logo's alt, else the media library's; the design's "{name} logo" when neither exists.
        logo: logo && { ...logo, alt: logo.alt || `${stegaClean(sponsor.title)} logo` },
        profile: profileHref && block.profileLabel ? { href: profileHref, label: block.profileLabel } : null,
      }}
    />
  )
}
