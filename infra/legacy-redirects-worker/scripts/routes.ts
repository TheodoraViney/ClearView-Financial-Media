#!/usr/bin/env bun
/**
 * Prints the Worker's routes, per zone, from the site's own lists: the editorial brands' primary hosts
 * (src/brands.ts) and the legacy scripts (src/lib/legacy-routes.ts). A route pattern takes a trailing `*` only, so
 * each legacy address family is one prefix; anything else under a prefix is passed to the origin by the Worker.
 *
 *   pnpm --filter @wb/legacy-redirects-worker routes
 */
import { BRANDS, EDITORIAL_BRAND_KEYS } from '../../../src/brands'
import { LEGACY_PAGE_SCRIPTS } from '../../../src/lib/legacy-routes'

const scripts = ['article', ...LEGACY_PAGE_SCRIPTS]

for (const key of EDITORIAL_BRAND_KEYS) {
  const { domain, host } = BRANDS[key]

  console.log(`# zone ${domain}`)

  for (const prefix of ['', '/html']) {
    for (const script of scripts) {
      console.log(`${host}${prefix}/${script}.php*`)
    }
  }

  console.log('')
}
