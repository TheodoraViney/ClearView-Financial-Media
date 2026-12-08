import { stegaClean } from 'next-sanity'

import { Chart, type ChartInput } from '@/components/charts'
import { ReportGate, ReportUnlockedOnly } from '@/components/report/ReportGate.client'
import { RichText } from '@/components/sections/article/ArticleBody'
import { Button } from '@/components/ui/Button'
import { cx } from '@/components/ui/cx'
import { TableOfContents } from '@/components/ui/TableOfContents'
import { trackAttributes } from '@/lib/analytics'
import type { ResearchReportBodyView } from '@/lib/research-report'
import { isDrawableChart, reportFigures, splitAtGate } from '@/lib/research-report-body'

type Block = ResearchReportBodyView['body'][number]

export function ResearchReportBody({
  report,
  slug,
  title,
  className,
}: {
  report: ResearchReportBodyView
  slug: string
  title: string
  className?: string
}) {
  const body = report.body.filter((block) => block._type !== 'chart' || isDrawableChart(block))
  const figures = reportFigures(body)
  const anchors = Object.fromEntries(report.chapters.map((chapter) => [chapter.key, chapter.id]))
  const { open, locked } = splitAtGate(body, report.gate.enabled)
  const contents = report.chapters.map(({ id, label }) => ({ id, label, level: 2 as const }))
  const pdf = report.pdfHref && stegaClean(report.pdfLabel).trim() ? { href: report.pdfHref, label: report.pdfLabel } : null

  const types = {
    chart: ({ value }: { value: ChartInput & { _key: string } }) => (
      <div data-flow="block">
        <Chart chart={value} number={figures[value._key]} />
      </div>
    ),
  }

  const text = (value: Block[]) =>
    value.length > 0 ? <RichText value={value} anchors={anchors} types={types} className="text-foreground" /> : null

  return (
    <div className={cx('flex flex-col gap-10', className)}>
      {report.contentsHeading && contents.length > 0 && (
        <TableOfContents items={contents} title={stegaClean(report.contentsHeading.text)} layout="stacked" />
      )}
      {text(open)}
      {locked.length > 0 && (
        <ReportGate slug={slug} reportTitle={title} gate={report.gate}>
          {text(locked)}
        </ReportGate>
      )}
      {pdf && (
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
      )}
    </div>
  )
}
