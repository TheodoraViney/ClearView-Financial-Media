/**
 * Paths of the listings that legacy addresses redirect to. Kept in a file of their own, free of imports, so the
 * legacy redirect tables (`legacy-routes.ts`) load in any runtime: the site, Node scripts and the legacy redirects
 * Worker (`infra/legacy-redirects-worker`). `categories.ts` and `links.ts` export them under the same names.
 */

/** The editorial brands' Categories page: the articles list. */
export const CATEGORIES_PATH = '/categories'

/**
 * The ClearView awards listing, a legacy clearviewpublishing.com path kept as it is (`/events-category/awards`). The
 * award category page's breadcrumb links here.
 */
export const AWARDS_LISTING_PATH = '/events-category/awards'

/**
 * The ClearView conference event listings by event type, legacy clearviewpublishing.com paths kept as they are
 * (`/events-category/{summits,briefings,webinar}`). The event page's breadcrumb links to its type's listing. All
 * three open the Events tab of the shared listings page, which lists every conference event whatever its type.
 */
export const EVENT_LISTING_PATHS = {
  summit: '/events-category/summits',
  briefing: '/events-category/briefings',
  webinar: '/events-category/webinar',
} as const

/**
 * The ClearView research listing, a legacy clearviewpublishing.com path kept as it is (`/resource-categories/research`):
 * the Research tab of the shared listings page.
 */
export const RESEARCH_LISTING_PATH = '/resource-categories/research'
