/**
 * Studio is hosted by Sanity at https://{STUDIO_HOST}.sanity.studio. There is one deployment: it is built for the
 * site environment it should point at (the Presentation previews and the calls to the site's own API routes), and
 * rebuilt for production at cutover under the same address.
 *
 * No imports: sanity.cli.ts reads this file before any path alias exists.
 */
export const STUDIO_HOST = 'wealthbriefing'

// `sanity dev`.
const STUDIO_DEV_ORIGIN = 'http://localhost:3333'

/** The origin Studio runs on for the current site environment. */
export function studioOrigin(siteEnv = process.env.NEXT_PUBLIC_SITE_ENV): string {
  return siteEnv === 'staging' || siteEnv === 'production' ? `https://${STUDIO_HOST}.sanity.studio` : STUDIO_DEV_ORIGIN
}
