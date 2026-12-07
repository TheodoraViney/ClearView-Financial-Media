import { stegaClean } from 'next-sanity'

import type { EventPartnerView } from '@/lib/event-page'
import { safeHref } from '@/lib/links'

import { toImage, type SanityImage } from './image'

/** A sponsor or partner company as the event and awards queries return it. */
type PartnerCompany = {
  _id: string
  title: string | null
  logo: SanityImage | null
  websiteUrl: string | null
  about: Extract<NonNullable<EventPartnerView['about']>, readonly unknown[]> | null
  aboutText: string | null
}

/**
 * A sponsor card (PartnerCard with the pop-up) for the event and awards pages: the logo, the About as plain text on the
 * card and as stored in the pop-up, and the website. A company unpublished or deleted after picking, or without a
 * name, is dropped.
 */
export function toPartners(companies: readonly (PartnerCompany | null)[] | null | undefined): EventPartnerView[] {
  return (companies ?? []).flatMap((company) => {
    if (!company?.title) {
      return []
    }

    const website = safeHref(company.websiteUrl)
    const description = company.aboutText?.trim()

    return [
      {
        key: company._id,
        name: company.title,
        label: stegaClean(company.title),
        logo: toImage(company.logo),
        description: description && stegaClean(description).trim() ? description : null,
        about: company.about && company.about.length > 0 ? company.about : null,
        // The website only: a site-relative or mailto value is not a company's site.
        href: website && /^https?:\/\//i.test(website) ? website : null,
      },
    ]
  })
}
