import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { NextRequest } from 'next/server'

import { siteFileHref } from '@/lib/sanity-files'
import { resolveWpUpload, WP_UPLOAD_URL_HEADER, WP_UPLOADS_MAP, wpUploadsKey } from '@/lib/wp-uploads'

/**
 * Redirects an old WordPress upload URL on ClearView Publishing (`/wp-content/uploads/...`) to the same file, with one
 * 301: a file (PDF, video, document) to the site's own `/files/` path (src/lib/sanity-files.ts), an image to the Sanity
 * CDN. The proxy rewrites those paths here, on the clearview brand only, with the original path in
 * the `x-wp-upload-url` request header.
 *
 * The target comes from `data/wp-uploads-redirects.json` (scripts/build-wp-uploads-redirects.mjs), read once per
 * instance from the deployment (see `outputFileTracingIncludes` in next.config). A key is tried as spelled, then in
 * lower case, then as one of WordPress's resized copies of a mapped image (wpUploadsVariants). Anything else is a
 * plain 404: a missing file, not a page, so neither the home page nor the brand's Page not found.
 */

const SANITY_CDN = 'https://cdn.sanity.io/'

type UploadsMap = { exact: Map<string, string>; lower: Map<string, string> }

// The map never changes within a deployment. A failed read is retried on the next request rather than kept.
let uploads: Promise<UploadsMap> | null = null

function loadMap(): Promise<UploadsMap> {
  if (!uploads) {
    // The ignore comment stops the bundler from tracing the whole project for this path.
    uploads = readFile(path.join(/* turbopackIgnore: true */ process.cwd(), WP_UPLOADS_MAP), 'utf8').then((text) => {
      const exact = new Map(Object.entries(JSON.parse(text) as Record<string, string>))
      const lower = new Map<string, string>()
      const ambiguous = new Set<string>()

      // Lower-case keys only where one file has that spelling; two files that differ only in case keep exact lookup.
      for (const [key, url] of exact) {
        const folded = key.toLowerCase()
        const seen = lower.get(folded)

        if (seen !== undefined && seen !== url) {
          ambiguous.add(folded)
        }

        lower.set(folded, url)
      }

      for (const key of ambiguous) {
        lower.delete(key)
      }

      return { exact, lower }
    })
    uploads.catch(() => {
      uploads = null
    })
  }

  return uploads
}

export async function GET(request: NextRequest, { params }: RouteContext<'/sites/[brand]/wp-upload'>) {
  const { brand } = await params
  const original = request.headers.get(WP_UPLOAD_URL_HEADER)

  if (brand !== 'clearview' || !original) {
    return notFound()
  }

  let map: UploadsMap

  try {
    map = await loadMap()
  } catch (error) {
    console.error('wp upload redirect: map unavailable', error)

    // Not a 404, which would tell search engines the file is gone.
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } })
  }

  const key = wpUploadsKey(original)
  const target = resolveWpUpload(key, (k) => map.exact.get(k)) ?? resolveWpUpload(key.toLowerCase(), (k) => map.lower.get(k))

  // A mis-built map must not send visitors anywhere but the Sanity CDN: treated as a miss.
  if (target === undefined || !target.startsWith(SANITY_CDN)) {
    // Logged so misses under live traffic can be reviewed after cutover.
    console.warn(`wp upload redirect miss: ${original}`)

    return notFound()
  }

  return new Response(null, {
    status: 301,
    // As the proxy's other 301s: an hour in browser and CDN caches.
    headers: { Location: siteFileHref(target) ?? target, 'Cache-Control': 'public, max-age=3600' },
  })
}

function notFound(): Response {
  return new Response('Not found\n', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}
