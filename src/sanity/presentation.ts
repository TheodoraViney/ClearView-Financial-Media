import { map } from 'rxjs'
import type { PluginOptions } from 'sanity'
import {
  defineDocuments,
  defineLocations,
  presentationTool,
  type DocumentLocationResolver,
  type DocumentLocationResolvers,
  type DocumentResolverContext,
} from 'sanity/presentation'

import { BRAND_KEYS, BRANDS, type BrandKey, brandOrigin, brandPath } from '@/brands'
import { COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID, companyProfilePath } from '@/lib/company-engagement'
import { HOME_PAGE_SLUG } from '@/lib/links'
import { SHARED_LISTINGS_PAGE_DOCUMENT_ID } from '@/lib/shared-listings'

// An awards edition or a conference event: both are served at /events/{slug} on ClearView.
const eventLocations = defineLocations({
  select: { title: 'title', slug: 'slug.current' },
  resolve: (doc) =>
    doc?.slug ? { locations: [{ title: doc.title ?? 'Untitled', href: brandPath('clearview', `/events/${doc.slug}`) }] } : null,
})

// A research report: its page at /resource/{slug} on ClearView.
const resourceLocations = defineLocations({
  select: { title: 'title', slug: 'slug.current' },
  resolve: (doc) =>
    doc?.slug
      ? { locations: [{ title: doc.title ?? 'Untitled', href: brandPath('clearview', `/resource/${doc.slug}`) }] }
      : null,
})

// The perspective a location query reads in: the Presentation stack, or published when it is empty.
const perspectiveOf = (stack: Parameters<DocumentLocationResolver>[0]['perspectiveStack']) =>
  stack.length > 0 ? stack : ('published' as const)

// A company's profile page on ClearView, under the Company Engagement page's current slug, which a field selection
// cannot reach: a query over both documents, listened to so a new slug moves the location. The page exists only while
// an awards edition, an event or a post names the company (COMPANY_HAS_PROFILE); the location is listed for any company
// with a slug, so the editor can open it.
const companyLocations: DocumentLocationResolver = ({ id, perspectiveStack, variant }, { documentStore }) =>
  documentStore
    .listenQuery(
      {
        fetch: `{
          "company": *[_id == $id][0]{ title, "slug": slug.current },
          "engagement": *[_id == $engagementId][0].slug.current
        }`,
        // Every version (draft, release, variant) of either document, not only the published ids.
        listen: '*[sanity::versionOf($id) || sanity::versionOf($engagementId)]',
      },
      { id, engagementId: COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID },
      { perspective: perspectiveOf(perspectiveStack), variant },
    )
    .pipe(
      map((result: { company?: { title?: string | null; slug?: string | null } | null; engagement?: string | null }) => {
        const path = companyProfilePath(result?.engagement, result?.company?.slug)

        return path ? { locations: [{ title: result.company?.title ?? 'Untitled', href: brandPath('clearview', path) }] } : null
      }),
    )

// The Editorial Board document on one brand: that brand's pages carrying an Editorial Board block, listened to so a
// page added, moved or renamed updates the list.
const editorialBoardLocations =
  (brand: BrandKey): DocumentLocationResolver =>
  ({ perspectiveStack, variant }, { documentStore }) =>
    documentStore
      .listenQuery(
        {
          fetch: `*[_type == "page" && brand == $brand && "editorialBoardBlock" in blocks[]._type]{ title, "slug": slug.current }`,
          listen: `*[_type == "page" && brand == $brand]`,
        },
        { brand },
        { perspective: perspectiveOf(perspectiveStack), variant },
      )
      .pipe(
        map((pages: { title?: string | null; slug?: string | null }[] | null) => {
          const locations = (pages ?? []).flatMap((page) =>
            page.slug ? [{ title: page.title ?? 'Untitled', href: brandPath(brand, `/${page.slug}`) }] : [],
          )

          return locations.length > 0 ? { locations } : null
        }),
      )

// The field selections below as a resolver of their own: one query projecting the same paths, listened to. Locations
// take either a map of selections or one resolver, and the company location needs a resolver.
const selectionLocations =
  (resolvers: DocumentLocationResolvers, own: Record<string, DocumentLocationResolver>): DocumentLocationResolver =>
  (params, context) => {
    if (own[params.type]) {
      return own[params.type](params, context)
    }

    const resolver = resolvers[params.type]

    if (!resolver || !('select' in resolver)) {
      return resolver ?? null
    }

    const projection = Object.entries(resolver.select)
      .map(([key, path]) => `"${key}": ${path}`)
      .join(', ')

    return context.documentStore
      .listenQuery(
        { fetch: `*[_id == $id][0]{ ${projection} }`, listen: '*[sanity::versionOf($id)]' },
        { id: params.id },
        { perspective: perspectiveOf(params.perspectiveStack), variant: params.variant },
      )
      .pipe(map((doc: Record<string, unknown> | null) => resolver.resolve(doc) ?? null))
  }

// The shared listings page's routes on ClearView: one `page` document with three tabs, never served at its slug.
// Summits, briefings and webinars all open the Events tab; bare /resource opens the Research tab.
const SHARED_LISTINGS_ROUTES = [
  { title: 'Awards', href: '/events-category/awards' },
  { title: 'Events', href: '/events-category/summits' },
  { title: 'Events (briefings)', href: '/events-category/briefings' },
  { title: 'Events (webinars)', href: '/events-category/webinar' },
  { title: 'Research', href: '/resource-categories/research' },
  { title: 'Research (/resource)', href: '/resource' },
]

export const presentationTools: PluginOptions[] = BRAND_KEYS.map((key) => {
  // A main document resolver's `params` replace the route's params rather than adding to them, so `$slug` and the
  // other route segments are passed on together with the fixed ones.
  const brandParams = ({ params }: DocumentResolverContext) => ({ ...params, brand: key })

  return presentationTool({
    name: `preview-${key}`,
    title: BRANDS[key].title,
    previewUrl: {
      initial: brandOrigin(key),
      previewMode: {
        enable: '/api/draft-mode/enable',
      },
    },
    allowOrigins: BRAND_KEYS.map(brandOrigin),
    resolve: {
      mainDocuments: defineDocuments([
        {
          route: '/',
          filter: '_type == "page" && brand == $brand && slug.current == "home"',
          params: brandParams,
        },
        {
          route: '/posts/:slug',
          filter: '_type == "post" && slug.current == $slug && $brand in brands',
          params: brandParams,
        },
        // Award category pages live on ClearView only. Their copy (description, eligibility, recognition, judging) is
        // on the category itself, so the category is the document to edit.
        ...(key === 'clearview'
          ? [
              {
                route: '/awards/:programme/:category',
                filter: '_type == "awardCategory" && slug.current == $category',
              },
              // Awards editions and conference events share /events/{slug}; the slug is unique across both types.
              {
                route: '/events/:slug',
                filter: '_type in ["awardsProgramme", "conferenceEvent"] && slug.current == $slug',
              },
              // A research report: the report's own fields.
              {
                route: '/resource/:slug',
                filter: '_type == "resource" && slug.current == $slug',
              },
              // The listing rows are the records' own; the blocks (hero, listing labels, sidebar) are the shared listings
              // page document's.
              ...SHARED_LISTINGS_ROUTES.map(({ href }) => ({
                route: href,
                filter: '_id == $id',
                params: { id: SHARED_LISTINGS_PAGE_DOCUMENT_ID },
              })),
              // A company profile under the Company Engagement page's slug: the company's own fields. The labels are
              // the Company page texts document's. After every fixed two-segment route above. The page itself is a
              // page at its slug (`/:slug` below).
              {
                route: '/:engagement/:slug',
                filter: '_type == "company" && slug.current == $slug && *[_id == $id][0].slug.current == $engagement',
                params: ({ params }: DocumentResolverContext) => ({ ...params, id: COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID }),
              },
            ]
          : []),
        {
          route: '/:slug',
          filter: '_type == "page" && brand == $brand && slug.current == $slug',
          params: brandParams,
        },
      ]),
      locations: selectionLocations({
        // Awards editions, conference events, research reports and company profiles are shared records, served on
        // ClearView only.
        ...(key === 'clearview'
          ? {
              awardsProgramme: eventLocations,
              conferenceEvent: eventLocations,
              resource: resourceLocations,
            }
          : {}),
        page: defineLocations({
          select: {
            id: '_id',
            title: 'title',
            slug: 'slug.current',
            brand: 'brand',
          },
          resolve: (doc) => {
            if (doc?.brand !== key) {
              return null
            }

            if (doc.id?.replace(/^drafts\./, '') === SHARED_LISTINGS_PAGE_DOCUMENT_ID) {
              return { locations: SHARED_LISTINGS_ROUTES.map((route) => ({ ...route, href: brandPath(key, route.href) })) }
            }

            return {
              locations: [
                {
                  title: doc?.title ?? 'Untitled',
                  href: doc?.slug === HOME_PAGE_SLUG ? '/' : brandPath(key, `/${doc?.slug}`),
                },
              ],
            }
          },
        }),
        post: defineLocations({
          select: {
            title: 'title',
            slug: 'slug.current',
            brands: 'brands',
          },
          resolve: (doc) => {
            if (!doc?.brands?.includes(key)) {
              return null
            }

            return {
              locations: [
                {
                  title: doc?.title ?? 'Untitled',
                  href: `/posts/${doc?.slug}`,
                },
              ],
            }
          },
        }),
      }, {
        editorialBoard: editorialBoardLocations(key),
        ...(key === 'clearview' ? { company: companyLocations } : {}),
      }),
    },
  })
})
