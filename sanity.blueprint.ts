import { defineBlueprint, defineDocumentFunction, defineSyncTagInvalidateFunction } from '@sanity/blueprints'

/**
 * Sanity resources deployed with `sanity blueprints deploy`, both scoped to the production dataset:
 * - the function that expires the site's cache when published content changes (functions/invalidate-tags). Sanity
 *   allows one such function per dataset;
 * - the function that clears a brand's archive pages from Cloudflare when its header or footer is published
 *   (functions/purge-archive-cache), twice, a minute and three minutes after the publish.
 * Their environment variables are set with `sanity functions env add`, not here, as this file is committed.
 */
export default defineBlueprint({
  resources: [
    defineSyncTagInvalidateFunction({
      name: 'invalidate-tags',
      // Up to three POSTs with 1 s and 4 s pauses, each with an 8 s timeout.
      timeout: 30,
      event: { resource: { type: 'dataset', id: 'hcxqlh4h.production' } },
    }),
    defineDocumentFunction({
      name: 'purge-archive-cache',
      // The second purge runs 180 s after the publish (PURGE_DELAYS_MS in the function).
      timeout: 200,
      event: {
        on: ['publish'],
        // The editorial brands' header and footer documents (src/brands.ts); ClearView has no archive.
        filter:
          '_id in ["header-wealthbriefing", "footer-wealthbriefing", "header-familywealthreport", "footer-familywealthreport", "header-wealthbriefingasia", "footer-wealthbriefingasia"]',
        projection: '{_id}',
        resource: { type: 'dataset', id: 'hcxqlh4h.production' },
      },
    }),
  ],
})
