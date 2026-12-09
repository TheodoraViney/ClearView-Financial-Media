import { LinkIcon } from '@sanity/icons/Link'
import { type ReferenceFilterResolver, defineField, defineType } from 'sanity'

import { isBrandKey, isEditorialBrandKey } from '@/brands'
import { COMPANY_ENGAGEMENT_PAGE_SLUG } from '@/lib/company-engagement'
import { LINK_HUBS } from '@/lib/links'
import { SHARED_LISTINGS_PAGE_SLUG } from '@/lib/shared-listings'

import { linkField } from '../fields'

// Pages served only by a route of their own (/events-category/…, /companies): their slug address is a 404.
const ROUTED_PAGE_SLUGS = [SHARED_LISTINGS_PAGE_SLUG, COMPANY_ENGAGEMENT_PAGE_SLUG]

/**
 * The menu's own brand comes from its document id, `header-{brand}` or `footer-{brand}`: only that brand's pages, and
 * taxonomy only on the editorial brands, since ClearView has no articles list and renders such a link as nothing.
 */
const menuTargets: ReferenceFilterResolver = ({ document }) => {
  const brand = String(document._id ?? '')
    .replace(/^drafts\./, '')
    .replace(/^(header|footer)-/, '')

  if (!isBrandKey(brand)) {
    return {}
  }

  const page = '_type == "page" && brand == $brand && !(slug.current in $routedSlugs)'

  return {
    filter: isEditorialBrandKey(brand) ? `(${page}) || _type in ["category", "topic", "region"]` : page,
    params: { brand, routedSlugs: ROUTED_PAGE_SLUGS },
  }
}

/** One header menu item: visible text plus where it goes. */
export const navLink = defineType({
  name: 'navLink',
  title: 'Link',
  type: 'object',
  icon: LinkIcon,
  fields: [
    defineField({
      name: 'label',
      title: 'Label',
      type: 'string',
      validation: (Rule) => Rule.required(),
    }),
    // `label` above is the visible text, so the link carries no label of its own. Header and footer menus link to
    // pages and, on the editorial brands, to the articles list filtered by a category, topic or region. No events or
    // awards, which keeps the search short; the listings have their own link type and anything else takes a web address.
    linkField({
      required: true,
      withLabel: false,
      documentTypes: ['page', 'category', 'topic', 'region'],
      filter: menuTargets,
    }),
    defineField({
      name: 'openInNewTab',
      title: 'Open in a new tab',
      type: 'boolean',
      initialValue: false,
    }),
  ],
  preview: {
    select: {
      label: 'label',
      kind: 'link.kind',
      external: 'link.external',
      hub: 'link.hub',
      internalTitle: 'link.internal.title',
    },
    prepare({ label, kind, external, hub, internalTitle }) {
      const target =
        kind === 'external'
          ? external
          : kind === 'hub'
            ? LINK_HUBS.find((candidate) => candidate.value === hub)?.title
            : internalTitle

      return {
        title: label || 'Untitled link',
        subtitle: target ? `→ ${target}` : 'No target',
        media: LinkIcon,
      }
    },
  },
})
