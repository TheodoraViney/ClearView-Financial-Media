import { brandOrigin } from '@/brands'

/** Set by the Studio build (sanity.cli.ts). Unset while Studio runs embedded in the site at /studio. */
export const isStandaloneStudio = process.env.NEXT_PUBLIC_STUDIO_STANDALONE === 'true'

/**
 * The URL of one of the site's API routes, as Studio must call it. Embedded Studio shares the site's origin; the
 * standalone one calls the ClearView host, which /api answers on like every brand host. The routes allow that
 * cross-origin call for the Studio origin only (src/lib/studio-cors.ts).
 */
export const siteApiUrl = (path: string) => (isStandaloneStudio ? `${brandOrigin('clearview')}${path}` : path)
