import type { NextConfig } from 'next'
import { sanity } from 'next-sanity/live/cache-life'

import { PRIMARY_HOST_PATTERN } from './src/brands'
import { SANITY_FILES_PATH } from './src/lib/sanity-files'
import { studioOrigin } from './src/sanity/studio-host'

const nextConfig: NextConfig = {
  cacheComponents: true,
  poweredByHeader: false,
  // The proxy removes trailing slashes itself, after the CMS redirect lookup, with a 301 (src/proxy.ts). Paths the
  // proxy skips (API, static files) are served as requested.
  skipTrailingSlashRedirect: true,
  // A route handler bundle refuses react-dom/server, so the PDF loads it through Node, and Nivo with it to share one React.
  serverExternalPackages: ['@nivo/bar', '@nivo/line', '@nivo/pie'],
  // The legacy and WordPress upload redirect handlers read their maps from disk, so they must ship with their functions.
  outputFileTracingIncludes: {
    // It also reads the archive sitemap data for the slug of an article the map does not name (src/lib/sitemap.ts).
    '/sites/\\[brand\\]/legacy-article': ['./data/legacy-redirects/*.json', './data/archive-sitemap/**/*.json'],
    '/sites/\\[brand\\]/wp-upload': ['./data/wp-uploads-redirects.json'],
    '/sites/\\[brand\\]/archive/sitemap/\\[file\\]': ['./data/archive-sitemap/**/*.json'],
    // The sitemap index names the archive files from each brand's archive index.
    '/sites/\\[brand\\]/sitemap-index': ['./data/archive-sitemap/*/index.json'],
    // Read from disk or imported at run time, so tracing cannot see them.
    '/sites/\\[brand\\]/resource/\\[slug\\]/pdf': [
      './src/lib/report-pdf/fonts/*.ttf',
      './node_modules/react-dom/server.node.js',
      './node_modules/react-dom/cjs/react-dom-server*.node.production.js',
    ],
  },
  cacheLife: {
    default: sanity,
  },
  experimental: {
    // `use cache` entries are keyed on the code that produced them, not on the deployment, so a deploy that leaves a
    // query unchanged keeps its cached Sanity reads. Turbopack only. Needs a fixed NEXT_SERVER_ACTIONS_ENCRYPTION_KEY:
    // without one every clean build hashes the code differently and the cache resets anyway.
    durableUseCacheEntries: true,
  },
  images: {
    // Sanity's CDN resizes and encodes; the Next.js optimizer is never used (no double encode). See the loader file.
    loader: 'custom',
    loaderFile: './src/sanity/image-loader.ts',
    // Must match IMAGE_QUALITY in the loader file.
    qualities: [80],
    // Next's defaults plus 2304 and 2560, so a 2x wide slot gets a step close to its need instead of a near-original.
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 2304, 2560, 3840],
    // Next's defaults plus 512, so a fixed slot of about 300px (a report cover) on a 1.75x phone is not sent at 640.
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384, 512],
  },
  async headers() {
    // Matched on the incoming path, before the proxy rewrites it, so every page and API route gets them.
    // No Content-Security-Policy and no framing header on the live site: ad creative needs the first, Presentation frames
    // the brand sites. Draft-mode responses get a frame-ancestors-only policy below.
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // The browsers' default, stated so older ones follow it too: other sites get the origin, never the path.
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // No preload at launch. Left out of `next dev`: HSTS ignores the port, so a pin picked up from
          // `pnpm dev:https` would break plain-http `pnpm dev` on the same {brand}.localhost names.
          ...(process.env.NODE_ENV === 'production'
            ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]
            : []),
        ],
      },
      {
        // Only a production build on a brand's live domain may be indexed (isIndexableHost in src/brands.ts). Every
        // other host (the vercel.app staging hosts, previews, localhost) gets noindex on every response, pages, archive,
        // redirects and API routes alike. Applied per request, outside any cache, so a shared cache entry never carries
        // one host's decision to another.
        source: '/:path*',
        ...(process.env.NEXT_PUBLIC_SITE_ENV === 'production'
          ? { missing: [{ type: 'host' as const, value: PRIMARY_HOST_PATTERN }] }
          : {}),
        headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
      },
      {
        // Draft mode only: Visual Editing talks to whichever window frames the page, so only Studio may frame drafts.
        // Studio can itself run inside the Sanity dashboard, and frame-ancestors checks every ancestor. No ads load in
        // draft mode. Keyed on the cookie's presence alone, which can only restrict.
        source: '/:path*',
        has: [{ type: 'cookie', key: '__prerender_bypass' }],
        headers: [{ key: 'Content-Security-Policy', value: `frame-ancestors ${studioOrigin()} https://www.sanity.io` }],
      },
    ]
  },
  async redirects() {
    // Studio used to be embedded here. It is hosted by Sanity now; old bookmarks land on the same tool and document.
    return [
      { source: '/studio', destination: studioOrigin(), permanent: false },
      { source: '/studio/:path*', destination: `${studioOrigin()}/:path*`, permanent: false },
      // Sanity files (src/lib/sanity-files.ts). On the brand hosts Cloudflare routes /files/* to the archive Worker and
      // this never runs; anywhere else, or if the Worker fails open, the file comes from the Sanity CDN. A redirect, not
      // a rewrite, so a 68 MB PDF never streams through Vercel.
      {
        source: `${SANITY_FILES_PATH}/:name`,
        destination: `https://cdn.sanity.io/files/${process.env.NEXT_PUBLIC_SANITY_PROJECT_ID}/${process.env.NEXT_PUBLIC_SANITY_DATASET}/:name`,
        permanent: false,
      },
    ]
  },
  async rewrites() {
    const archiveOrigin = process.env.ARCHIVE_ORIGIN?.replace(/\/+$/, '')

    // Images and files of archived articles, which the records reference as /archive-media/..., come from the
    // archive Worker on every brand host. The proxy skips this prefix, so the path is never brand-rewritten.
    return archiveOrigin
      ? [{ source: '/archive-media/:path*', destination: `${archiveOrigin}/media/:path*` }]
      : []
  },
}

export default nextConfig
