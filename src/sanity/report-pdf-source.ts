import { brandOrigin } from '@/brands'
import type { RemoteImage, ReportPdfSource } from '@/lib/report-pdf'
import type { ResearchReportView } from '@/lib/research-report'

import { toAssetUrl, toImage } from './image'
import type { REPORT_PDF_BRAND_QUERY_RESULT } from './types'

const remote = (image: { src: string; width: number; height: number } | null): RemoteImage | null =>
  image ? { src: image.src, width: image.width, height: image.height } : null

function brandLogo(brand: REPORT_PDF_BRAND_QUERY_RESULT): RemoteImage | null {
  const src = toAssetUrl(brand?.logo?.url)
  const width = brand?.logo?.width
  const height = brand?.logo?.height

  return src && width && height ? { src, width, height } : null
}

export function toReportPdfSource(view: ResearchReportView, brand: REPORT_PDF_BRAND_QUERY_RESULT): ReportPdfSource | null {
  const report = view.report

  if (!report) return null

  const brandTitle = brand?.title?.trim()
  const bodyImages = Object.fromEntries(
    report.body.flatMap((block) => {
      const image = block._type === 'image' ? remote(toImage(block)) : null

      return image ? [[block._key, image]] : []
    }),
  )

  return {
    title: view.title,
    edition: view.edition,
    date: view.date,
    label: view.typeLabel.trim() || null,
    publication: brandTitle ? { name: brandTitle, logo: brandLogo(brand) } : null,
    partner: view.researchPartner ? { name: view.researchPartner.name, logo: remote(view.researchPartner.logo) } : null,
    contentsHeading: report.contentsHeading?.text ?? null,
    chapters: report.chapters,
    body: report.body,
    bodyImages,
    linkOrigin: brandOrigin('clearview'),
    contributorsHeading: view.contributors?.heading?.text ?? null,
    contributors: (view.contributors?.people ?? []).map((person) => ({
      key: person.key,
      name: person.name,
      jobTitle: person.jobTitle,
      company: person.company,
      photo: remote(person.photo),
    })),
  }
}
