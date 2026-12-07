import { stegaClean } from 'next-sanity'

import { checkChart, isChartTypeName, type ChartTable } from '@/lib/charts'
import { cx } from '@/components/ui/cx'
import { ResearchChartGauges } from '@/components/ui/ResearchChartGauges.client'

import { ChartCanvas } from './ChartCanvas.client'
import { ChartFrame } from './ChartFrame'
import { gaugeProps } from './gauge'
import { chartLegend } from './nivo/props'
import type { ChartFormat, ChartInput } from './types'

// Stega is stripped from the values that are compared, measured or put in attributes; the visible title, takeaway and
// source keep it, so click-to-edit still finds them.
function cleanInput(chart: ChartInput) {
  return {
    type: stegaClean(chart.chartType),
    format: { prefix: stegaClean(chart.prefix) || null, suffix: stegaClean(chart.suffix) || null } satisfies ChartFormat,
    table: {
      series: chart.series?.map((series) => stegaClean(series)),
      rows: chart.rows?.map((row) => row && { label: stegaClean(row.label), values: row.values }),
    },
  }
}

function Gauges({ table, format, max }: { table: ChartTable; format: ChartFormat; max: number | null }) {
  const gauges = gaugeProps(table, format, max)

  return (
    <div className={cx('mx-auto grid w-full divide-x divide-border', gauges.length > 1 ? 'max-w-md grid-cols-2' : 'max-w-60')}>
      {gauges.map((gauge) => (
        <ResearchChartGauges key={gauge.key} gauges={[gauge]} variant="split" />
      ))}
    </div>
  )
}

/** A report chart block: checked by `checkChart`, drawn in a ChartFrame, or nothing at all when the check fails. */
export function Chart({ chart, number, className }: { chart: ChartInput; number?: number; className?: string }) {
  const { type, format, table } = cleanInput(chart)
  const max = chart.max ?? null
  const check = checkChart(type, table, { max })

  if (!check.ok || !isChartTypeName(type)) return null

  const frame = { number, title: chart.title, takeaway: chart.takeaway, source: chart.source, format, className }

  if (type === 'gauge')
    return (
      <ChartFrame {...frame} table={check.table} drawn={false}>
        <Gauges table={check.table} format={format} max={max} />
      </ChartFrame>
    )

  return (
    <ChartFrame
      {...frame}
      table={check.table}
      legend={chartLegend(type, check.table, format)}
      legendPlacement={type === 'pie' ? 'side' : 'above'}
      legendShape={type === 'line' ? 'line' : 'square'}
    >
      <ChartCanvas type={type} table={check.table} format={format} />
    </ChartFrame>
  )
}
