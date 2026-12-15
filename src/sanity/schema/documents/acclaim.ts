import { BookIcon } from '@sanity/icons/Book'
import { defineField, defineType } from 'sanity'

import { altField, legacyWpIdField } from '../fields'

/**
 * An Acclaim magazine, migrated from WordPress.
 *
 * The site has no Acclaim page: an awards edition links to its magazine through `awardsProgramme.acclaim`, and the
 * link opens the uploaded `pdf` in a new tab (`acclaimLink` in queries.ts, `acclaimHref`). There is no fallback, so
 * the PDF is required. The thumbnail is a small cover in the link row (`LinkRow` `image`): 160px wide (224 from md) at
 * its own ratio, cut at the bottom past A4 height, so it has no hotspot.
 *
 * Studio shows Title, Magazine PDF, Thumbnail image and Awards programme. The rest is WordPress data the site does not
 * read, kept but hidden: the slug (kept for the legacy `/acclaim/{slug}/` redirects, so not required on new records)
 * and the legacy id. `programme` is not read by the site either; it tells editors which programme a magazine belongs
 * to. The WordPress Issuu id and embed code are not kept: Issuu is no longer used.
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
      validation: (Rule) => Rule.required(),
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
    { ...legacyWpIdField, hidden: true },
  ],
  preview: {
    select: { title: 'title', pdfName: 'pdf.asset.originalFilename', media: 'thumbnailImage' },
    prepare({ title, pdfName, media }) {
      return {
        title: title || 'Untitled acclaim',
        subtitle: pdfName || 'No PDF',
        media,
      }
    },
  },
})
