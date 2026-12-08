import { brandOrigin } from '@/brands'

/**
 * The URL of one of the site's API routes, as Studio must call it. Studio runs on its own origin, so it calls the
 * ClearView host, which /api answers on like every brand host. The routes allow that cross-origin call for the
 * Studio origin only (src/lib/studio-cors.ts).
 */
export const siteApiUrl = (path: string) => `${brandOrigin('clearview')}${path}`
