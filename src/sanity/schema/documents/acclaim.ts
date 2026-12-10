import { BookIcon } from '@sanity/icons/Book'
import { defineField, defineType } from 'sanity'

import { altField, legacyWpIdField } from '../fields'

function hasPdf(document: unknown): boolean {
  return Boolean((document as { pdf?: { asset?: { _ref?: string } } } | undefined)?.pdf?.asset?._ref)
}

/**
 * An Acclaim magazine. 8 records, migrated from WordPress.
 *
 * The site has no Acclaim page: an awards edition links to its magazine through
 * `awardsProgramme.acclaim`, and the link opens the uploaded `pdf` in a new tab, or `link` when no PDF is uploaded
 * (`acclaimLink` in queries.ts, `acclaimHref`). `link` takes any address: the Issuu reader, a PDF, another page.
 * One of the two is required; with both, Link carries a warning that it is not used. The thumbnail is a small cover in
 * the link row (`LinkRow` `image`): 160px wide (224 from md) at its own ratio, cut at the bottom past A4 height, so it
 * has no hotspot.
 *
 * Studio shows Title, Magazine PDF, Link, Thumbnail image and Awards programme. The rest is WordPress data the site does
 * not read, kept but hidden: the slug (kept for the legacy `/acclaim/{slug}/` redirects, so not required on new
 * records), the Issuu id and embed code, and the legacy id. `programme` is not read by the site either; it tells
 * editors which programme a magazine belongs to.
 */
export const acclaim = defineType({
  name: 'acclaim',
  title: 'Acclaim',
  type: 'document',
  icon: BookIcon,
  fields: [
    defineField({
      name: 'title',
      title: 'Title',
      type: 'string',
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'slug',
      title: 'Slug',
      type: 'slug',
      options: { source: 'title', maxLength: 96 },
      hidden: true,
    }),
    defineField({
      name: 'pdf',
      title: 'Magazine PDF',
      type: 'file',
      options: { accept: 'application/pdf' },
    }),
    defineField({
      name: 'link',
      title: 'Link',
      type: 'url',
      description: 'Used when no PDF is uploaded: Issuu or any page.',
      validation: (Rule) => [
        Rule.uri({ scheme: ['https'] }),
        Rule.custom((link, { document }) =>
          link || hasPdf(document) ? true : 'Upload a PDF or add a link.',
        ),
        Rule.custom((link, { document }) =>
          link && hasPdf(document) ? 'The awards page opens the PDF. This link is not used.' : true,
        ).warning(),
      ],
    }),
    defineField({
      name: 'thumbnailImage',
      title: 'Thumbnail image',
      type: 'image',
      fields: [altField],
    }),
    defineField({
      name: 'programme',
      title: 'Awards programme',
      type: 'reference',
      to: [{ type: 'awardsProgrammeGroup' }],
    }),
    defineField({
      name: 'issuuId',
      title: 'Issuu ID',
      type: 'string',
      hidden: true,
      validation: (Rule) =>
        Rule.regex(/^[0-9a-f]{32}$/, { name: 'Issuu document hash', invert: false }),
    }),
    defineField({
      name: 'embedCode',
      title: 'Issuu embed code',
      type: 'text',
      rows: 6,
      hidden: true,
    }),
    { ...legacyWpIdField, hidden: true },
  ],
  preview: {
    select: { title: 'title', link: 'link', media: 'thumbnailImage' },
    prepare({ title, link, media }) {
      return {
        title: title || 'Untitled acclaim',
        subtitle: link || 'No link',
        media,
      }
    },
  },
})
