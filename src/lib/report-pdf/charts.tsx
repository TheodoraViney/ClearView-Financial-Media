import { Bar } from '@nivo/bar'
import { Line } from '@nivo/line'
import { Pie } from '@nivo/pie'
import type { ReactElement } from 'react'

import { gaugeProps } from '@/components/charts/gauge'
import { NIVO_PROPS, chartHeight, chartLegend, lineProps, pieProps, type ChartLegendItem } from '@/components/charts/nivo/props'
import type { ChartFormat, NivoChartType } from '@/components/charts/types'
import { checkChart, type ChartTable } from '@/lib/charts'
import type { ResearchReportBody, ResearchReportBodyBlock } from '@/lib/research-report'
import { reportFigures } from '@/lib/research-report-body'

import { parseSvg, type SvgNode } from './svg'
import { FIGURE_WIDTH, FONT_FAMILY } from './theme'

type ChartBlock = Extract<ResearchReportBodyBlock, { _type: 'chart' }>

type FigureText = { number: number; title: string | null; takeaway: string | null; source: string | null }

export type GaugeFigureItem = { key: string; label: string; value: string; percent: number; current: boolean }

export type PreparedFigure = FigureText &
  (
    | { kind: 'chart'; type: NivoChartType; svg: SvgNode; width: number; legend: ChartLegendItem[] | null }
    | { kind: 'gauge'; gauges: GaugeFigureItem[] }
  )

/** The drawing width in chart pixels, as wide as the web's assumed column, so labels wrap as they do on the site. */
const CHART_PIXELS = 640

/** A pie is drawn as a square beside its legend. */
const PIE_PIXELS = 260
const PIE_POINTS = 190

const filled = (value: string | null | undefined) => (value?.trim() ? value.trim() : null)

const toTable = (chart: ChartBlock) => ({
  series: chart.series,
  rows: chart.rows?.map((row) => row && { label: row.label, values: row.values }),
})

// React DOM's server renderer is refused inside a Next route handler bundle, so it is loaded at run time by Node,
// together with the Nivo packages (serverExternalPackages in next.config.ts), so both use one React.
async function staticMarkupRenderer() {
  const { renderToStaticMarkup } = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ 'react-dom/server')

  return renderToStaticMarkup
}

function chartElement(type: NivoChartType, table: ChartTable, format: ChartFormat, width: number, height: number): ReactElement {
  const input = { width, height, ...format, fontFamily: FONT_FAMILY }
  const size = { width, height, animate: false, renderWrapper: false }

  if (type === 'line') return <Line {...lineProps(table, input)} {...size} />
  if (type === 'pie') return <Pie {...pieProps(table, input)} {...size} />

  return <Bar {...NIVO_PROPS[type](table, input)} {...size} />
}

function drawChart(
  render: (element: ReactElement) => string,
  type: NivoChartType,
  table: ChartTable,
  format: ChartFormat,
): { svg: SvgNode; width: number } | null {
  const pixels = type === 'pie' ? PIE_PIXELS : CHART_PIXELS
  const svg = parseSvg(render(chartElement(type, table, format, pixels, chartHeight(type, table, pixels, format))))

  return svg ? { svg, width: type === 'pie' ? PIE_POINTS : FIGURE_WIDTH } : null
}

/**
 * The body's figures by block key, numbered as on the web (reportFigures). A chart that fails `checkChart` is left out
 * and takes no number, as the site draws nothing for it.
 */
export async function prepareFigures(body: ResearchReportBody): Promise<Map<string, PreparedFigure>> {
  const charts = body.filter((block): block is ChartBlock => block._type === 'chart')
  const numbers = reportFigures(body)
  const figures = new Map<string, PreparedFigure>()

  if (charts.length === 0) return figures

  const render = await staticMarkupRenderer()

  for (const chart of charts) {
    const max = chart.max ?? null
    const check = checkChart(chart.chartType, toTable(chart), { max })
    const number = numbers[chart._key]

    if (!check.ok || !chart.chartType || number === undefined) continue

    const format: ChartFormat = { prefix: filled(chart.prefix), suffix: filled(chart.suffix) }
    const text: FigureText = {
      number,
      title: filled(chart.title),
      takeaway: filled(chart.takeaway),
      source: filled(chart.source),
    }

    if (chart.chartType === 'gauge') {
      const gauges = gaugeProps(check.table, format, max).map(({ key, label, value, percent, current }) => ({
        key,
        label,
        value,
        percent,
        current,
      }))

      figures.set(chart._key, { ...text, kind: 'gauge', gauges })
      continue
    }

    const drawn = drawChart(render, chart.chartType, check.table, format)

    if (drawn) {
      figures.set(chart._key, {
        ...text,
        kind: 'chart',
        type: chart.chartType,
        ...drawn,
        legend: chartLegend(chart.chartType, check.table, format),
      })
    }
  }

  return figures
}
