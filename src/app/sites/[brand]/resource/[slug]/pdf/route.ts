import { brandDocumentId, RESEARCH_REPORT_PAGE_ID } from '@/brands'
import { AD_POSITIONS, type AdUnits } from '@/lib/gam'
import { renderReportPdf } from '@/lib/report-pdf'
import { cachedSanity, type DynamicFetchOptions } from '@/sanity/live'
import { REPORT_PDF_BRAND_QUERY, RESEARCH_REPORT_PAGE_QUERY, RESEARCH_REPORT_QUERY } from '@/sanity/queries'
import { toReportPdfSource } from '@/sanity/report-pdf-source'
import { toResearchReportView } from '@/sanity/research-report-view'
import { PLACEHOLDER_SLUG } from '@/sanity/static-params'

/**
 * A research report's body as a PDF, `/resource/{slug}/pdf` on ClearView (researchPdfHref): the title page, the
 * contents and the body, from published content only. 404 on any other host, for an unknown slug, and for a report
 * whose body is not shown (`view.report` is null), as the page shows no PDF link then.
 *
 * Cached like the report page: the one placeholder param makes the route prerenderable per slug, so a report's PDF is
 * rendered on its first request and then served from the route cache. The rendering runs inside a `'use cache'`
 * function built on cachedSanity, so the cache entry carries the Sanity Live tags of the report and its labels and
 * expires with them, when an editor publishes a change.
 */
export function generateStaticParams() {
  return [{ brand: 'clearview', slug: PLACEHOLDER_SLUG }]
}

const PUBLISHED: DynamicFetchOptions = { perspective: 'published', stega: false }

const NO_ADS = Object.fromEntries(Object.keys(AD_POSITIONS).map((position) => [position, null])) as AdUnits

function decodeSlug(slug: string): string {
  try {
    return decodeURIComponent(slug)
  } catch {
    return slug
  }
}

async function reportPdf(slug: string): Promise<Uint8Array | null> {
  'use cache'

  const [{ data: report }, { data: copy }] = await Promise.all([
    cachedSanity({ query: RESEARCH_REPORT_QUERY, params: { slug }, ...PUBLISHED }),
    cachedSanity({ query: RESEARCH_REPORT_PAGE_QUERY, params: { id: RESEARCH_REPORT_PAGE_ID }, ...PUBLISHED }),
  ])

  if (!report || !copy) return null

  const view = toResearchReportView({ report, copy, ads: NO_ADS, mostRead: [] })
  const publication = view.report?.publication
  const { data: brand } = publication
    ? await cachedSanity({ query: REPORT_PDF_BRAND_QUERY, params: { id: brandDocumentId(publication) }, ...PUBLISHED })
    : { data: null }
  const source = toReportPdfSource(view, brand)

  return source ? renderReportPdf(source) : null
}

const notFound = () =>
  new Response('Not found\n', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' },
  })

/** The file name in Content-Disposition: ASCII for every client, the exact slug for those that read RFC 5987. */
function contentDisposition(slug: string): string {
  const ascii = slug.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'report'

  return `inline; filename="${ascii}.pdf"; filename*=UTF-8''${encodeURIComponent(slug)}.pdf`
}

export async function GET(_request: Request, { params }: RouteContext<'/sites/[brand]/resource/[slug]/pdf'>) {
  const { brand, slug: rawSlug } = await params
  const slug = decodeSlug(rawSlug)

  if (brand !== 'clearview' || slug === PLACEHOLDER_SLUG) {
    return notFound()
  }

  const pdf = await reportPdf(slug)

  if (!pdf) {
    return notFound()
  }

  return new Response(Buffer.from(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': contentDisposition(slug),
      'X-Robots-Tag': 'noindex',
    },
  })
}
