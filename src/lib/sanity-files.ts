/**
 * Sanity file assets (PDFs, videos, downloads) on the site's own hosts: `/files/{sha1}.{ext}` instead of
 * `https://cdn.sanity.io/files/{project}/{dataset}/{sha1}.{ext}`.
 *
 * On the brand hosts Cloudflare sends `/files/*` to the archive Worker (`infra/archive-worker`), which serves an R2
 * copy of the file, so Sanity's billed bandwidth is spent once per file instead of once per download. Everywhere else
 * (vercel.app staging hosts, previews, localhost) the redirect in `next.config.ts` sends the request on to the Sanity
 * CDN. The request never streams the file through Vercel. See docs/infrastructure.md, "Sanity files".
 *
 * Keep this file free of `@/` imports: `next.config.ts` loads it.
 */

/** Path prefix the Worker route and the redirect match. */
export const SANITY_FILES_PATH = '/files'

/** A file asset's CDN URL: project, dataset, `{sha1}.{ext}`, and an optional query such as `?dl=`. */
const SANITY_FILE_URL = /^https:\/\/cdn\.sanity\.io\/files\/([a-z0-9]+)\/([a-z0-9_-]+)\/([0-9a-f]{40}\.[a-z0-9]{1,10})(\?[^#]*)?$/

/**
 * The site path for a Sanity file URL of this project and dataset, query kept. Any other value, including another
 * dataset's file, an image URL or null, is returned as it is.
 */
export function siteFileHref(
  href: string | null,
  projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID,
  dataset = process.env.NEXT_PUBLIC_SANITY_DATASET,
): string | null {
  if (!href) {
    return href
  }

  const match = SANITY_FILE_URL.exec(href)

  if (!match || match[1] !== projectId || match[2] !== dataset) {
    return href
  }

  return `${SANITY_FILES_PATH}/${match[3]}${match[4] ?? ''}`
}
