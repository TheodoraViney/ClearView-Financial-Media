import {
  defineArrayMember,
  defineField,
  defineType,
  type SlugValue,
  type ValidationContext,
} from 'sanity'

import { BRAND_KEYS, BRANDS, isBrandKey } from '@/brands'
import { isCategoriesPageDocumentId } from '@/lib/categories'
import {
  COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID,
  COMPANY_ENGAGEMENT_SLUG_PATTERN,
  FORMER_SLUG_SEED,
  isCompanyEngagementPageId,
  RESERVED_PAGE_SLUGS,
} from '@/lib/company-engagement'
import { SHARED_LISTINGS_PAGE_DOCUMENT_ID, SHARED_LISTINGS_TABS } from '@/lib/shared-listings'

import { pageBlocksField } from '../blocks'
import { seoField } from '../objects/seo'

// The home page is the page with the slug "home". Its banners sit between three block lists; other pages have one.
const isHome = (document: unknown) =>
  (document as { slug?: { current?: string } } | undefined)?.slug?.current === 'home'
const notHome = ({ document }: { document?: unknown }) => !isHome(document)

// The Categories page (the articles list) is one page per editorial brand with the fixed id `page-categories-{brand}`,
// served at /categories by its own route, so its brand and slug are fixed. It is built from blocks like any page.
const isCategoriesPage = (document: unknown) => isCategoriesPageDocumentId((document as { _id?: string } | undefined)?._id)

// The shared listings page (ClearView's awards, events and research lists) is the page with the fixed id
// SHARED_LISTINGS_PAGE_DOCUMENT_ID and the slug "shared-listings". It is built from blocks like any page, but served only
// at /events-category/{awards,summits,briefings,webinar} and /resource-categories/research, never at /shared-listings,
// so its brand and slug are fixed.
const SHARED_LISTINGS_TAB_TITLES = { awards: 'Awards', events: 'Events', research: 'Research' } as const

const isSharedListingsPage = (document: unknown) =>
  String((document as { _id?: string } | undefined)?._id ?? '').replace(/^drafts\./, '') === SHARED_LISTINGS_PAGE_DOCUMENT_ID

// The Company Engagement page (ClearView's company directory) is the page with the fixed id
// COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID. It is built from blocks like any page and served at its slug, with the company
// profiles under it (/{slug}/{company}/), so its brand is fixed and its slug editable. A publish that changes the slug
// records the old one in `formerSlugs` (src/sanity/actions/former-slugs.ts); the proxy redirects those addresses.
const isCompanyEngagementPage = (document: unknown) => isCompanyEngagementPageId((document as { _id?: string } | undefined)?._id)

// Pages served by a route of their own, whose brand the route relies on.
const isFixedBrandPage = (document: unknown) =>
  isCategoriesPage(document) ||
  isSharedListingsPage(document) ||
  isCompanyEngagementPage(document)

// Pages whose route also relies on the slug.
const isFixedSlugPage = (document: unknown) => isCategoriesPage(document) || isSharedListingsPage(document)

/**
 * The ClearView address rules for a slug: not a route prefix of the site (RESERVED_PAGE_SLUGS), not an address the
 * Company Engagement page left (its former slugs redirect), and on that page one plain lowercase segment.
 */
async function clearviewSlugErrors(value: SlugValue | undefined, context: ValidationContext): Promise<string | true> {
  const document = context.document as { _id?: string; brand?: string } | undefined
  const slug = value?.current

  if (!slug || document?.brand !== 'clearview') {
    return true
  }

  const engagement = isCompanyEngagementPage(document)

  if (engagement && !COMPANY_ENGAGEMENT_SLUG_PATTERN.test(slug)) {
    return 'Use lowercase letters, digits and hyphens only, for example industry-engagement'
  }

  if (RESERVED_PAGE_SLUGS.includes(slug.toLowerCase())) {
    return `/${slug}/ is an address of the site itself. Choose another slug.`
  }

  if (engagement) {
    return true
  }

  const former = await context
    .getClient({ apiVersion: '2026-09-01' })
    .fetch<string[] | null>(`*[_id == $id][0].formerSlugs`, { id: COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID })

  return [...FORMER_SLUG_SEED, ...(former ?? [])].some((old) => old.toLowerCase() === slug.toLowerCase())
    ? `/${slug}/ redirects to the Company Engagement page, which used to live there. Choose another slug.`
    : true
}

export const page = defineType({
  name: 'page',
  title: 'Page',
  type: 'document',
  groups: [
    { name: 'content', title: 'Content', default: true },
    { name: 'seo', title: 'SEO' },
  ],
  fields: [
    defineField({
      name: 'brand',
      title: 'Brand',
      type: 'string',
      group: 'content',
      options: {
        list: BRAND_KEYS.map((key) => ({
          title: BRANDS[key].title,
          value: key,
        })),
        layout: 'radio',
        direction: 'horizontal',
      },
      readOnly: ({ document }) => isFixedBrandPage(document),
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'title',
      title: 'Title',
      type: 'string',
      group: 'content',
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'slug',
      title: 'Slug',
      type: 'slug',
      group: 'content',
      // Read-only on the Categories and shared listings pages, which their own routes serve. The Company Engagement
      // page's slug moves the page and its company profiles; its old addresses redirect.
      description: 'Changing it breaks the page’s live address.',
      readOnly: ({ document }) => isFixedSlugPage(document),
      options: {
        source: 'title',
        isUnique: async (slug, context) => {
          const { document, getClient } = context
          const brand = document?.brand as string | undefined

          if (!brand) {
            return true
          }

          const client = getClient({ apiVersion: '2026-09-01' })
          const id = document?._id.replace(/^drafts\./, '')

          const params = {
            slug,
            brand,
            draft: `drafts.${id}`,
            published: id,
          }

          const query = `!defined(*[_type=="page" && slug.current==$slug && brand==$brand && !(_id in [$draft,$published])][0]._id)`

          return client.fetch(query, params)
        },
      },
      validation: (Rule) => Rule.required().custom(clearviewSlugErrors),
    }),
    // The Company Engagement page's earlier slugs, filled on publish (src/sanity/actions/former-slugs.ts): the proxy
    // answers /{former}/… with a 301 to the same path under the current slug.
    defineField({
      name: 'formerSlugs',
      title: 'Former slugs',
      type: 'array',
      of: [defineArrayMember({ type: 'string' })],
      hidden: true,
      readOnly: true,
    }),
    // `blocks` keeps its name on the home page too, so its blocks above Banner 3 needed no move.
    pageBlocksField('blocks', {
      title: 'Blocks',
      group: 'content',
      // Banners are placed by the page template.
      description: 'On the home page: the blocks above Banner 3.',
    }),
    pageBlocksField('blocksMiddle', {
      title: 'Blocks between Banner 3 and Banner 4',
      group: 'content',
      description: 'Empty: no Banner 4.',
      hidden: notHome,
    }),
    pageBlocksField('blocksBottom', {
      title: 'Blocks below Banner 4',
      group: 'content',
      hidden: notHome,
    }),
    // The shared listings page serves three tabs at their own addresses, each with its own title and description.
    { ...seoField(), hidden: ({ document }) => isSharedListingsPage(document) },
    ...SHARED_LISTINGS_TABS.map((tab) =>
      defineField({
        name: `${tab}Seo`,
        title: `SEO: ${SHARED_LISTINGS_TAB_TITLES[tab]} tab`,
        type: 'seo',
        group: 'seo',
        hidden: ({ document }) => !isSharedListingsPage(document),
        validation: (Rule) =>
          Rule.custom((value, context) => (!value && isSharedListingsPage(context.document) ? 'Required' : true)),
      }),
    ),
  ],
  // The brand and the address under the title, so the four "Contact" or "Privacy policy" pages tell apart in reference
  // pickers, lists and search.
  preview: {
    select: { title: 'title', brand: 'brand', slug: 'slug.current' },
    prepare({ title, brand, slug }) {
      const brandTitle = typeof brand === 'string' && isBrandKey(brand) ? BRANDS[brand].title : null
      const path = typeof slug === 'string' ? (slug === 'home' ? '/' : `/${slug}`) : null

      return {
        title: title || 'Untitled page',
        subtitle: [brandTitle ?? 'No brand', path].filter(Boolean).join(' · '),
      }
    },
  },
})
