import { isBrandKey } from '@/brands'
import { brandFaviconIco, fetchBrandSeo } from '@/sanity/seo'

/**
 * `/favicon.ico` per brand: a redirect to the brand's favicon from Brand settings, as a 48×48 PNG on the Sanity CDN.
 * Pages name their icons in the head (brandIcons), so this answers what names none: an XML sitemap, a PDF, a tool
 * that asks for the address directly. A 302, so a new favicon in Brand settings shows within the hour; 404 without one.
 */
export async function GET(_request: Request, { params }: RouteContext<'/sites/[brand]/favicon.ico'>) {
  const { brand } = await params
  const location = isBrandKey(brand) ? brandFaviconIco((await fetchBrandSeo(brand)).favicon) : null

  if (!location) {
    return new Response(null, { status: 404 })
  }

  return new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'public, max-age=3600' } })
}
