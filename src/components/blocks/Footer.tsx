import { stegaClean } from 'next-sanity'

import type { BrandKey } from '@/brands'
import { GroupFooter } from '@/components/sections/footer/GroupFooter'
import { PublicationFooter } from '@/components/sections/footer/PublicationFooter'
import type { FooterColumn, FooterProps, FooterSocialLink } from '@/components/sections/footer/types'
import { safeHref } from '@/lib/links'
import { brandTitle } from '@/sanity/brand-title'
import { toAssetUrl } from '@/sanity/image'

import { isPresent, toLink, toLogo, type ShellData } from './shell'

/**
 * The copyright line as typed in the CMS, year included: nothing here reads the date, so the footer changes only when
 * its document is published. A `{year}` left from when the year was filled in is dropped, never shown.
 */
function toCopyright(value: string | null | undefined): string {
  return (value ?? '').replaceAll('{year}', '').replace(/ {2,}/g, ' ').trim()
}

/** Site footer for the brand being rendered. The footer document's type picks the layout. */
export function Footer({ data, brand }: { data: ShellData; brand: BrandKey }) {
  const { footer } = data

  if (!footer) {
    return null
  }

  const columns: FooterColumn[] = (footer.columns ?? [])
    .map((column): FooterColumn | null => {
      const links = (column.links ?? []).map((link) => toLink(link, brand)).filter(isPresent)

      return column.title && links.length > 0 ? { key: column._key, title: column.title, links } : null
    })
    .filter(isPresent)

  const social: FooterSocialLink[] = (footer.social ?? [])
    .map((item): FooterSocialLink | null => {
      // The name becomes the link's aria-label, so it must be free of stega characters.
      const name = stegaClean(item.name)?.trim()
      const href = safeHref(stegaClean(item.url))
      const iconSrc = toAssetUrl(item.icon?.asset?.url)

      return name && href && iconSrc ? { key: item._key, name, href, iconSrc } : null
    })
    .filter(isPresent)

  const props: FooterProps = {
    logo: toLogo(
      data.brand?.footerLogo?.asset ? data.brand.footerLogo : data.brand?.logo,
      brandTitle(brand, data.brand?.title),
      data.brand?.logo?.alt,
    ),
    description: footer.description ?? '',
    columns,
    socialHeading: footer.socialHeading ?? '',
    social,
    copyright: toCopyright(footer.copyright),
    cookieSettingsLabel: footer.cookieSettingsLabel ?? '',
  }

  if (stegaClean(footer._type) === 'publicationFooter') {
    return <PublicationFooter {...props} publisherLine={footer.publisherLine ?? ''} />
  }

  return <GroupFooter {...props} />
}
