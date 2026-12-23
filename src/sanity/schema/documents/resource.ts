import { DocumentPdfIcon } from '@sanity/icons/DocumentPdf'
import { defineArrayMember, defineField, defineType } from 'sanity'

import { BRANDS, EDITORIAL_BRAND_KEYS } from '@/brands'
import { RELATED_RESEARCH_COUNT, publishedId } from '@/lib/research-report'
import { AutoFillPicksInput } from '@/sanity/components/auto-fill-picks-input'
import { PeopleSortInput } from '@/sanity/components/people-sort-input'

import { altField, legacyWpIdField, urlSlugValidation } from '../fields'
import { seoField } from '../objects/seo'

/**
 * A research report or post-forum report, with its page at /resource/{slug} on ClearView Publishing.
 *
 * URLs are preserved: /resource/{slug}/ stays as it is, and
 * /resource-categories/research/ is a live listing with its own title and
 * canonical, so `category` has to survive the migration.
 *
 * The report is written in `body` (Report tab): its Heading 2s are the chapters of the page's section navigation, and
 * the site generates the PDF from it (/resource/{slug}/pdf). Under the report the page shows the contributors
 * (`authors`), the research partner and related research. The page's labels live on the "Resource page texts"
 * document (RESEARCH_REPORT_PAGE_ID).
 *
 * `downloadFile` keeps the designed PDF a migrated report came with, attached to the record only: the site neither
 * shows nor links it.
 *
 * Three source fields are empty on all 12 records and are not carried over:
 * `make_author_company`, `cyph_author_company` and `resource_running_time`.
 *
 * `download_thumbnail` is one ACF image field in WordPress but holds two kinds of
 * attachment: 6 of the 12 records point at a real image, the other 6 at the report
 * PDF itself (`FWRCybersecurityForumReport2026.pdf` and five more). An `image`
 * field cannot hold a PDF, so the two are split here and the migration routes each
 * attachment by its MIME type.
 *
 * `legacyWpId` stays defined, hidden: the WordPress refresh tooling matches documents by it.
 */
export const resource = defineType({
  name: 'resource',
  title: 'Resource',
  type: 'document',
  icon: DocumentPdfIcon,
  groups: [
    { name: 'details', title: 'Header', default: true },
    { name: 'report', title: 'Report' },
    { name: 'seo', title: 'SEO' },
  ],
  fieldsets: [{ name: 'dateline', title: 'Date and edition', options: { columns: 2 } }],
  fields: [
    defineField({
      name: 'title',
      title: 'Title',
      type: 'string',
      group: 'details',
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'slug',
      title: 'Slug',
      type: 'slug',
      group: 'details',
      options: { source: 'title', maxLength: 96 },
      description: 'Changing it breaks a live URL.',
      validation: urlSlugValidation,
    }),
    defineField({
      name: 'publishedAt',
      title: 'Publication date',
      type: 'datetime',
      group: 'details',
      fieldset: 'dateline',
      initialValue: () => new Date().toISOString(),
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'edition',
      title: 'Edition',
      type: 'string',
      group: 'details',
      fieldset: 'dateline',
    }),
    defineField({
      name: 'category',
      title: 'Category',
      type: 'string',
      group: 'details',
      options: {
        list: [{ title: 'Research', value: 'research' }],
      },
      // Every report lists on /resource-categories/research and in Highlights only with category "research", and it
      // is the one value there is, so editors never see the field: new reports get it as their initial value.
      // Show it again once the client confirms more categories.
      initialValue: 'research',
      hidden: true,
    }),
    defineField({
      name: 'publication',
      title: 'Publication shown on the PDF',
      type: 'string',
      group: 'details',
      options: {
        list: EDITORIAL_BRAND_KEYS.map((key) => ({ title: BRANDS[key].title, value: key })),
        layout: 'radio',
        direction: 'horizontal',
      },
    }),
    defineField({
      name: 'standfirst',
      title: 'Standfirst',
      type: 'text',
      rows: 3,
      group: 'details',
    }),
    defineField({
      name: 'downloadThumbnail',
      title: 'Cover',
      type: 'image',
      group: 'details',
      options: { hotspot: true },
      fields: [altField],
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'downloadFile',
      title: 'PDF file',
      type: 'file',
      group: 'details',
      description: 'Attached to the record only, not shown on the site.',
    }),
    defineField({
      name: 'body',
      title: 'Report',
      type: 'reportBody',
      group: 'report',
      description: 'Each Heading 2 starts a chapter.',
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'gateEnabled',
      title: 'Require the gate form',
      type: 'boolean',
      group: 'report',
      initialValue: false,
      description: 'Without a Gate block the whole report is locked.',
    }),
    defineField({
      name: 'authors',
      title: 'Participants and authors',
      type: 'array',
      group: 'report',
      of: [defineArrayMember({ type: 'reference', to: [{ type: 'person' }] })],
      validation: (Rule) => Rule.unique(),
      components: { input: PeopleSortInput },
    }),
    defineField({
      name: 'researchPartner',
      title: 'Research partner',
      type: 'object',
      group: 'report',
      options: { collapsible: false },
      fields: [
        defineField({
          name: 'company',
          title: 'Company',
          type: 'reference',
          to: [{ type: 'company' }],
          options: { disableNew: true },
          validation: (Rule) =>
            Rule.custom((value, context) => {
              const parent = context.parent as { description?: string } | undefined

              return value || !parent?.description?.trim() ? true : 'Choose the company, or clear the description'
            }),
        }),
        defineField({
          name: 'description',
          title: 'Description',
          type: 'text',
          rows: 2,
        }),
      ],
    }),
    defineField({
      name: 'relatedResearch',
      title: 'Related research',
      type: 'array',
      group: 'report',
      description: 'Empty places fill automatically with the latest reports.',
      components: { input: AutoFillPicksInput },
      of: [
        defineArrayMember({
          type: 'reference',
          to: [{ type: 'resource' }],
          options: {
            disableNew: true,
            filter: ({ document }) => {
              const id = publishedId(document._id)

              return { filter: '!(_id in [$id, $draft])', params: { id, draft: `drafts.${id}` } }
            },
          },
        }),
      ],
      validation: (Rule) =>
        Rule.max(RELATED_RESEARCH_COUNT)
          .unique()
          .custom((items: { _ref?: string }[] | undefined, context) => {
            const id = context.document?._id ? publishedId(context.document._id) : null

            return id && (items ?? []).some((item) => item._ref === id) ? 'A report cannot be related to itself' : true
          }),
    }),
    seoField(),
    { ...legacyWpIdField, hidden: true },
    defineField({
      name: 'legacyArticleId',
      title: 'Legacy article ID',
      type: 'number',
      readOnly: true,
      hidden: true,
    }),
  ],
  orderings: [
    {
      title: 'Published, newest first',
      name: 'publishedAtDesc',
      by: [{ field: 'publishedAt', direction: 'desc' }],
    },
  ],
  preview: {
    select: {
      title: 'title',
      category: 'category',
      slug: 'slug.current',
      publishedAt: 'publishedAt',
      media: 'downloadThumbnail',
    },
    prepare({ title, category, slug, publishedAt, media }) {
      const date = typeof publishedAt === 'string' ? publishedAt.slice(0, 10) : undefined
      const label = category || (slug ? `/resource/${slug}` : 'No category')

      return {
        title: title || 'Untitled resource',
        subtitle: [label, date].filter(Boolean).join(' · '),
        media,
      }
    },
  },
})
