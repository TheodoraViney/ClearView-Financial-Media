export const CHART_TYPE_NAMES = ['bar', 'barGrouped', 'barStacked', 'line', 'pie', 'gauge'] as const

export type ChartTypeName = (typeof CHART_TYPE_NAMES)[number]

export const CHART_TYPE_LABELS: Record<ChartTypeName, string> = {
  bar: 'Bar',
  barGrouped: 'Grouped bar',
  barStacked: 'Stacked bar',
  line: 'Line',
  pie: 'Pie',
  gauge: 'Gauge',
}

export type ChartRow = { label: string; values: number[] }

export type ChartTable = { series: string[]; rows: ChartRow[] }

export type ChartCheckOptions = { max?: number | null }

export type ChartIssue = { path: string; message: string }

export type ChartCheck = { ok: true; table: ChartTable } | { ok: false; errors: ChartIssue[] }

export const isChartTypeName = (value: unknown): value is ChartTypeName =>
  typeof value === 'string' && (CHART_TYPE_NAMES as readonly string[]).includes(value)
