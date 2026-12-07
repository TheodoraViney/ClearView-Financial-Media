import { renderToBuffer } from '@react-pdf/renderer'
import { createElement } from 'react'

import type { ResearchReportBody } from '@/lib/research-report'

import { prepareFigures } from './charts'
import { ReportDocument, type ReportDocumentProps } from './document'
import { registerReportFonts } from './fonts'
import { loadImage, type LoadedImage, type RemoteImage } from './images'

export type { RemoteImage } from './images'

export type ReportPdfSource = {
  title: string
  edition: string | null
  date: string | null
  label: string | null
  publication: { name: string; logo: RemoteImage | null } | null
  partner: { name: string; logo: RemoteImage | null } | null
  contentsHeading: string | null
  chapters: { key: string; id: string; label: string }[]
  body: ResearchReportBody
  bodyImages: Record<string, RemoteImage>
  linkOrigin: string | null
}

const LOGO_PIXELS = 800
const BODY_IMAGE_PIXELS = 1600

async function loadBodyImages(images: Record<string, RemoteImage>): Promise<Map<string, LoadedImage>> {
  const loaded = await Promise.all(
    Object.entries(images).map(async ([key, image]) => {
      const format = /\.(png|svg|gif)(\?|$)/i.test(image.src) ? 'png' : 'jpg'

      return [key, await loadImage(image, { width: BODY_IMAGE_PIXELS, format })] as const
    }),
  )

  return new Map(loaded.filter((entry): entry is [string, LoadedImage] => entry[1] !== null))
}

// With chapters it renders twice: the first pass finds each chapter's page for the contents.
export async function renderReportPdf(source: ReportPdfSource): Promise<Uint8Array> {
  registerReportFonts()

  const [publicationLogo, partnerLogo, images, figures] = await Promise.all([
    loadImage(source.publication?.logo, { width: LOGO_PIXELS, format: 'png' }),
    loadImage(source.partner?.logo, { width: LOGO_PIXELS, format: 'png' }),
    loadBodyImages(source.bodyImages),
    prepareFigures(source.body),
  ])
  const chapters = source.chapters.map((chapter, index) => ({ ...chapter, number: String(index + 1).padStart(2, '0') }))
  const pages = new Map<string, number>()
  const props: ReportDocumentProps = {
    title: source.title,
    edition: source.edition,
    date: source.date,
    label: source.label,
    publication: source.publication && { name: source.publication.name, logo: publicationLogo },
    partner: source.partner && { name: source.partner.name, logo: partnerLogo },
    contentsHeading: source.contentsHeading,
    body: source.body,
    chapters,
    figures,
    images,
    linkOrigin: source.linkOrigin,
    chapterPages: null,
    onChapterPage: (key, page) => pages.set(key, page),
  }

  if (chapters.length > 0) {
    await renderToBuffer(createElement(ReportDocument, props) as Parameters<typeof renderToBuffer>[0])
  }

  const pdf = await renderToBuffer(
    createElement(ReportDocument, { ...props, chapterPages: pages, onChapterPage: () => {} }) as Parameters<typeof renderToBuffer>[0],
  )

  return new Uint8Array(pdf)
}
