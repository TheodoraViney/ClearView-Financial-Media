import { z } from 'zod'
import { formatChartValue } from './format'
import { toIssues } from './issues'
import {
  CHART_TYPE_LABELS,
  type ChartCheckOptions,
  type ChartIssue,
  type ChartTable,
  type ChartTypeName,
} from './types'

export type ChartTypeDefinition = {
  label: string
  /** Type-specific minimums on a table that already passed the shared shape check in `checkChart`. */
  check: (table: ChartTable, options: ChartCheckOptions) => ChartIssue[]
  example: { table: ChartTable; options?: ChartCheckOptions }
}

export const GAUGE_DEFAULT_MAX = 100

const exactlyOneSeries = (noun: string) => z.array(z.string()).length(1, `A ${noun} takes one column of values.`)

const atLeastSeries = (noun: string, count: number) =>
  z.array(z.string()).min(count, `A ${noun} takes at least ${count} columns of values.`)

const rowsOf = (value: z.ZodNumber = z.number()) => z.array(z.object({ label: z.string(), values: z.array(value) }))

const atLeastRows = (noun: string, count: number, value?: z.ZodNumber) =>
  rowsOf(value).min(count, `A ${noun} takes at least ${count} rows.`)

const bySchema =
  (schema: z.ZodType) =>
  (table: ChartTable): ChartIssue[] => {
    const result = schema.safeParse(table)

    return result.success ? [] : toIssues(result.error)
  }

const pieSchema = z.object({
  series: exactlyOneSeries('pie chart'),
  rows: atLeastRows('pie chart', 2, z.number().min(0, 'A pie chart cannot show negative values.')).refine(
    (rows) => rows.length < 2 || rows.reduce((sum, row) => sum + Math.max(row.values[0] ?? 0, 0), 0) > 0,
    'A pie chart needs at least one value above zero.',
  ),
})

function checkGauge(table: ChartTable, { max }: ChartCheckOptions): ChartIssue[] {
  const scale = max ?? GAUGE_DEFAULT_MAX
  const valid = typeof scale === 'number' && Number.isFinite(scale) && scale > 0
  const range = `A gauge value must be between 0 and ${formatChartValue(valid ? scale : GAUGE_DEFAULT_MAX)}.`
  const issues = bySchema(
    z.object({
      series: exactlyOneSeries('gauge'),
      rows: rowsOf(
        z
          .number()
          .min(0, range)
          .max(valid ? scale : Infinity, range),
      )
        .min(1, 'A gauge takes 1 or 2 rows.')
        .max(2, 'A gauge takes 1 or 2 rows.'),
    }),
  )(table)

  return valid ? issues : [{ path: 'max', message: 'The scale maximum must be a number above zero.' }, ...issues]
}

export const CHART_TYPES: Record<ChartTypeName, ChartTypeDefinition> = {
  bar: {
    label: CHART_TYPE_LABELS.bar,
    check: bySchema(z.object({ series: exactlyOneSeries('bar chart'), rows: atLeastRows('bar chart', 2) })),
    example: {
      table: {
        series: ['Assets under management (US$bn)'],
        rows: [
          { label: 'Switzerland', values: [2410] },
          { label: 'Singapore', values: [1530] },
          { label: 'Hong Kong', values: [1210] },
          { label: 'United Kingdom', values: [980] },
        ],
      },
    },
  },
  barGrouped: {
    label: CHART_TYPE_LABELS.barGrouped,
    check: bySchema(
      z.object({ series: atLeastSeries('grouped bar chart', 2), rows: atLeastRows('grouped bar chart', 2) }),
    ),
    example: {
      table: {
        series: ['2024', '2025'],
        rows: [
          { label: 'Equities', values: [42, 45] },
          { label: 'Fixed income', values: [28, 25] },
          { label: 'Alternatives', values: [18, 21] },
        ],
      },
    },
  },
  barStacked: {
    label: CHART_TYPE_LABELS.barStacked,
    check: bySchema(
      z.object({ series: atLeastSeries('stacked bar chart', 2), rows: atLeastRows('stacked bar chart', 2) }),
    ),
    example: {
      table: {
        series: ['Increase', 'No change', 'Decrease'],
        rows: [
          { label: 'Private markets', values: [61, 30, 9] },
          { label: 'Digital assets', values: [24, 52, 24] },
          { label: 'Cash', values: [12, 40, 48] },
        ],
      },
    },
  },
  line: {
    label: CHART_TYPE_LABELS.line,
    check: bySchema(z.object({ series: atLeastSeries('line chart', 1), rows: atLeastRows('line chart', 2) })),
    example: {
      table: {
        series: ['Asia', 'Europe'],
        rows: [
          { label: '2021', values: [3.2, 1.1] },
          { label: '2022', values: [-1.4, -2.6] },
          { label: '2023', values: [2.8, 0.9] },
          { label: '2024', values: [4.1, 1.7] },
        ],
      },
    },
  },
  pie: {
    label: CHART_TYPE_LABELS.pie,
    check: bySchema(pieSchema),
    example: {
      table: {
        series: ['Share of respondents (%)'],
        rows: [
          { label: 'Family office', values: [38] },
          { label: 'Private bank', values: [34] },
          { label: 'Independent adviser', values: [28] },
        ],
      },
    },
  },
  gauge: {
    label: CHART_TYPE_LABELS.gauge,
    check: checkGauge,
    example: {
      table: {
        series: ['Share of firms (%)'],
        rows: [
          { label: 'Use AI in client reporting', values: [64] },
          { label: 'Plan to within two years', values: [22] },
        ],
      },
      options: { max: 100 },
    },
  },
}
