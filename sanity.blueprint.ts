import { defineBlueprint, defineSyncTagInvalidateFunction } from '@sanity/blueprints'

/**
 * Sanity resources deployed with `sanity blueprints deploy`: the function that expires the site's cache when published
 * content changes (functions/invalidate-tags). Scoped to the production dataset; Sanity allows one such function per
 * dataset. Its environment variables are set with `sanity functions env add`, not here, as this file is committed.
 */
export default defineBlueprint({
  resources: [
    defineSyncTagInvalidateFunction({
      name: 'invalidate-tags',
      // Up to three POSTs with 1 s and 4 s pauses, each with an 8 s timeout.
      timeout: 30,
      event: { resource: { type: 'dataset', id: 'hcxqlh4h.production' } },
    }),
  ],
})
