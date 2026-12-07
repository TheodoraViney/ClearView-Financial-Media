import type { NextConfig } from 'next'
import { sanity } from 'next-sanity/live/cache-life'

const nextConfig: NextConfig = {
  cacheComponents: true,
  poweredByHeader: false,
  // The proxy removes trailing slashes itself, after the CMS redirect lookup, with a 301 (src/proxy.ts). Paths the
  // proxy skips (Studio, API, static files) are served as requested.
  skipTrailingSlashRedirect: true,
  // The research report PDF draws its charts with Nivo and React DOM's server renderer, which a route handler bundle
  // refuses; both load through Node at run time instead, so they share one React (src/lib/report-pdf/charts.tsx).
  serverExternalPackages: ['@nivo/bar', '@nivo/line', '@nivo/pie'],
  // The legacy redirect handler reads its map shards from disk, so they must ship with its function.
  outputFileTracingIncludes: {
    '/sites/\\[brand\\]/legacy-article': ['./data/legacy-redirects/*.json'],
    '/sites/\\[brand\\]/archive/sitemap/\\[file\\]': ['./data/archive-sitemap/**/*.json'],
    // The sitemap index names the archive files from each brand's archive index.
    '/sites/\\[brand\\]/sitemap-index': ['./data/archive-sitemap/*/index.json'],
    // The PDF's fonts are read from disk, and React DOM's server renderer is imported at run time, untraced.
    '/sites/\\[brand\\]/resource/\\[slug\\]/pdf': [
      './src/lib/report-pdf/fonts/*.ttf',
      './node_modules/react-dom/server.node.js',
      './node_modules/react-dom/cjs/react-dom-server*.node.production.js',
    ],
  },
  cacheLife: {
    default: sanity,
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
    // Matched on the incoming path, before the proxy rewrites it, so every page, API route and the Studio get them.
    // No Content-Security-Policy and no framing header: ad creative needs the first, Presentation frames the brand sites.
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // The browsers' default, stated so older ones follow it too: other sites get the origin, never the path.
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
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
