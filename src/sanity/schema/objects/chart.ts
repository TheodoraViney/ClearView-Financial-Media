import { BarChartIcon } from '@sanity/icons/BarChart'
import { type Path, defineArrayMember, defineField, defineType } from 'sanity'

import { checkChart } from '@/lib/charts/check'
import { CHART_TYPE_LABELS, CHART_TYPE_NAMES, isChartTypeName } from '@/lib/charts/types'
import { ChartInput } from '@/sanity/components/chart-input'

type ChartValue = {
  chartType?: string
  max?: number
  series?: string[]
  rows?: { _key?: string; label?: string; values?: number[] }[]
}

/**
 * A checkChart path (`rows[2].values[1]`) as a Sanity path relative to the chart. A row index becomes its `_key`, as
 * Studio matches markers on keyed array members by key.
 */
function toSanityPath(path: string, rows: ChartValue['rows']): Path {
  return path
    .split(/[.[\]]+/)
    .filter(Boolean)
    .map((segment, index, segments) => {
      if (!/^\d+$/.test(segment)) {
        return segment
      }

      const position = Number(segment)
      const key = segments[index - 1] === 'rows' && index === 1 ? rows?.[position]?._key : undefined

      return key ? { _key: key } : position
    })
}

const chartRow = defineArrayMember({
  type: 'object',
  name: 'chartRow',
  title: 'Row',
  fields: [
    defineField({
      name: 'label',
      title: 'Label',
      type: 'string',
      description: 'The category or year, for example "2025" or "Europe".',
    }),
    defineField({
      name: 'values',
      title: 'Values',
      type: 'array',
      description: 'One number per series, in the order of the series.',
      of: [defineArrayMember({ type: 'number' })],
    }),
  ],
  preview: {
    select: { label: 'label', values: 'values' },
    prepare: ({ label, values }) => ({
      title: label || 'No label',
      subtitle: Array.isArray(values) ? values.join(' · ') : undefined,
    }),
  },
})

/**
 * A chart in the report body: one table of data (`series` and `rows`) whatever the chart type, so changing the type
 * never loses data. `checkChart` (src/lib/charts) is the one gate: Studio validation here, and both renderers, which
 * skip a chart that fails it.
 */
export const chart = defineType({
  name: 'chart',
  title: 'Chart',
  type: 'object',
  icon: BarChartIcon,
  components: { input: ChartInput },
  fields: [
    defineField({
      name: 'chartType',
      title: 'Chart type',
      type: 'string',
      options: {
        list: CHART_TYPE_NAMES.map((value) => ({ title: CHART_TYPE_LABELS[value], value })),
      },
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'title',
      title: 'Title',
      type: 'string',
      description: 'The figure caption, shown above the chart.',
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'takeaway',
      title: 'Takeaway',
      type: 'text',
      rows: 2,
      description: 'Optional. One sentence: what the reader should see in the chart.',
    }),
    defineField({
      name: 'source',
      title: 'Source',
      type: 'string',
      description: 'Optional. Shown under the chart, for example "ClearView survey of 120 family offices, 2025".',
    }),
    defineField({
      name: 'prefix',
      title: 'Before each value',
      type: 'string',
      description: 'Optional unit before the number, for example "US$".',
    }),
    defineField({
      name: 'suffix',
      title: 'After each value',
      type: 'string',
      description: 'Optional unit after the number, for example "%" or "bn".',
    }),
    defineField({
      name: 'max',
      title: 'Scale maximum',
      type: 'number',
      description: 'The top of the gauge scale, for example 7 for a score out of 7. Leave empty for 100.',
      hidden: ({ parent }) => (parent as ChartValue | undefined)?.chartType !== 'gauge',
    }),
    defineField({
      name: 'series',
      title: 'Series',
      type: 'array',
      description: 'The column names: one per line or bar colour, for example "2024" and "2025".',
      of: [defineArrayMember({ type: 'string' })],
    }),
    defineField({
      name: 'rows',
      title: 'Rows',
      type: 'array',
      description: 'One row per category, with a label and one value per series.',
      of: [chartRow],
    }),
    defineField({
      name: 'sourceText',
      title: 'Source data',
      type: 'text',
      rows: 4,
      description: 'The text or table the data was taken from. Kept for reference, not shown on the site.',
    }),
  ],
  validation: (Rule) =>
    Rule.custom((value: ChartValue | undefined) => {
      if (!value) {
        return true
      }

      const rows = (value.rows ?? []).map((row) => ({ label: row.label, values: row.values ?? [] }))
      const result = checkChart(value.chartType, { series: value.series ?? [], rows }, { max: value.max ?? null })

      if (result.ok) {
        return true
      }

      // An empty type is already flagged by the field's own required rule.
      const errors = result.errors.filter((error) => error.path !== 'chartType' || value.chartType)

      return errors.length > 0
        ? errors.map((error) => ({ message: error.message, path: toSanityPath(error.path, value.rows) }))
        : true
    }),
  preview: {
    select: { title: 'title', chartType: 'chartType', rows: 'rows' },
    prepare: ({ title, chartType, rows }) => {
      const count = Array.isArray(rows) ? rows.length : 0

      return {
        title: title || 'Untitled chart',
        subtitle: [
          isChartTypeName(chartType) ? `${CHART_TYPE_LABELS[chartType]} chart` : 'No chart type',
          `${count} ${count === 1 ? 'row' : 'rows'}`,
        ].join(' · '),
        media: BarChartIcon,
      }
    },
  },
})
