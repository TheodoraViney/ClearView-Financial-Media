import { describe, expect, test } from 'bun:test'

import { brandUrl, EDITORIAL_BRAND_KEYS } from '../brands'
import { isLegacyRedirectPath, resolveLegacyPage } from './legacy-routes'
import { AWARDS_LISTING_PATH, CATEGORIES_PATH } from './listing-paths'

const NO_QUERY = new URLSearchParams()

describe('legacy section archives and login', () => {
  const targets: Record<string, string> = {
    wtawardsarchive: brandUrl('clearview', AWARDS_LISTING_PATH),
    guestarticlearchive: CATEGORIES_PATH,
    wtexpertviewarchive: CATEGORIES_PATH,
    sponsporedarchive: CATEGORIES_PATH,
    archive_read: CATEGORIES_PATH,
    login: '/',
  }

  for (const [script, target] of Object.entries(targets)) {
    for (const path of [`/${script}.php`, `/html/${script}.php`, `/html/${script}.php/`, `/${script}.php/_`]) {
      test(`${path} on every editorial brand`, () => {
        for (const brand of EDITORIAL_BRAND_KEYS) {
          expect(isLegacyRedirectPath(path, brand)).toBe(true)
          expect(resolveLegacyPage(path, NO_QUERY, brand)).toEqual({ path: target })
        }
      })
    }
  }

  test('not on ClearView Publishing', () => {
    expect(isLegacyRedirectPath('/login.php', 'clearview')).toBe(false)
    expect(resolveLegacyPage('/html/wtawardsarchive.php', NO_QUERY, 'clearview')).toBeNull()
  })

  test('other .php paths stay unmatched', () => {
    for (const path of ['/cms/login.php', '/html/404.php', '/search_company_keyword.php', '/html/login.php.bak']) {
      expect(isLegacyRedirectPath(path, 'wealthbriefing')).toBe(false)
    }
  })
})
