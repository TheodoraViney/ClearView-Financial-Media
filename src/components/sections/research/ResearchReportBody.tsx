import { stegaClean } from 'next-sanity'
import type { ReactNode } from 'react'

import { Chart, type ChartInput } from '@/components/charts'
import { ReportGate, ReportUnlockedOnly } from '@/components/report/ReportGate.client'
import { RichText } from '@/components/sections/article/ArticleBody'
import { Button } from '@/components/ui/Button'
import { Figure } from '@/components/ui/Figure'
import { Media } from '@/components/ui/Media'
import { cx } from '@/components/ui/cx'
import { trackAttributes } from '@/lib/analytics'
import type { ResearchReportBodyView } from '@/lib/research-report'
import { isDrawableChart, reportFigures, splitAtGate } from '@/lib/research-report-body'
import { toImage } from '@/sanity/image'

type Block = ResearchReportBodyView['body'][number]

// The text column at its widest (the report column less its inset), the viewport below the header breakpoint.
const IMAGE_SIZES = '(min-width: 75rem) 864px, 100vw'

export function ResearchReportBody({
  report,
  slug,
  title,
  className,
  after,
}: {
  report: ResearchReportBodyView
  slug: string
  title: string
  className?: string
  /** Sections that follow the report (Contributors, Research partner): behind the gate with the rest of the report. */
  after?: ReactNode
}) {
  const body = report.body.filter((block) => block._type !== 'chart' || isDrawableChart(block))
  const figures = reportFigures(body)
  const anchors = Object.fromEntries(report.chapters.map((chapter) => [chapter.key, chapter.id]))
  const { open, locked } = splitAtGate(body, report.gate.enabled)
  const pdf = report.pdfHref && stegaClean(report.pdfLabel).trim() ? { href: report.pdfHref, label: report.pdfLabel } : null

  const types = {
    chart: ({ value }: { value: ChartInput & { _key: string } }) => (
      <div data-flow="block">
        <Chart chart={value} number={figures[value._key]} />
      </div>
    ),
    // Figures taken from report PDFs are often small rasters: never wider than their own pixels, so none is blown up.
    image: ({ value }: { value: Parameters<typeof toImage>[0] }) => {
      const image = toImage(value)

      return image ? (
        <div data-flow="block" style={{ maxWidth: image.width }}>
          <Figure>
            <Media image={image} sizes={IMAGE_SIZES} natural />
          </Figure>
        </div>
      ) : null
    },
  }

  const text = (value: Block[]) =>
    value.length > 0 ? <RichText value={value} anchors={anchors} types={types} className="text-foreground" /> : null

  const download = pdf && (
    <ReportUnlockedOnly slug={slug} gateEnabled={report.gate.enabled}>
      <div className="flex">
        <Button
          href={pdf.href}
          newTab
          track={trackAttributes('report_download', { report: stegaClean(title) })}
          icon="download-tray"
          padding="wide"
          size="compact"
          className="w-full md:w-auto"
        >
          {pdf.label}
        </Button>
      </div>
    </ReportUnlockedOnly>
  )

  return (
    <div className={cx('flex flex-col gap-10', className)}>
      {text(open)}
      {locked.length > 0 ? (
        <ReportGate slug={slug} reportTitle={title} gate={report.gate}>
          <div className="flex flex-col gap-10">
            {text(locked)}
            {download}
          </div>
          {after}
        </ReportGate>
      ) : (
        <>
          {download}
          {/* The sections bring their own 64px top margin. */}
          {after && <div className="-mt-10">{after}</div>}
        </>
      )}
    </div>
  )
}
