import { BarChartIcon } from '@sanity/icons/BarChart'
import { WarningOutlineIcon } from '@sanity/icons/WarningOutline'
import { defineField, defineType } from 'sanity'

import { checkChart } from '@/lib/charts/check'
import { chartIssueText, describeChartTable, parseChartData } from '@/lib/charts/data'
import { CHART_TYPE_LABELS, CHART_TYPE_NAMES, type ChartIssue, isChartTypeName } from '@/lib/charts/types'
import { ChartDataInput } from '@/sanity/components/chart-data-input'
import { ChartInput } from '@/sanity/components/chart-input'

type ChartValue = { chartType?: string; max?: number; data?: string }

const MAX_LISTED_ERRORS = 4

/**
 * The editor's problems with a chart's data, in sentences: what `parseChartData` cannot read, else what `checkChart`
 * refuses for the chosen type. The type and the scale maximum are left to their own fields.
 */
export function chartDataProblems(chart: ChartValue | undefined): string[] {
  const parsed = parseChartData(chart?.data)

  if (!parsed.ok) return parsed.errors.map((issue) => chartIssueText(issue))

  const check = checkChart(chart?.chartType, parsed.table, { max: chart?.max ?? null })
  const issues: ChartIssue[] = check.ok ? [] : check.errors.filter((issue) => issue.path !== 'chartType' && issue.path !== 'max')

  return issues.map((issue) => chartIssueText(issue, parsed.table))
}

/**
 * A chart in the report body: one table of data, stored as the text the editor pasted or typed in `data` (a range
 * from Excel or Google Sheets, comma separated text or JSON, see src/lib/charts/data.ts), so changing the type never
 * loses data. `checkChart` is the one gate: Studio validation here, and both renderers, which skip a chart that fails.
 */
export const chart = defineType({
  name: 'chart',
  title: 'Chart',
  type: 'object',
  icon: BarChartIcon,
  components: { input: ChartInput },
  fieldsets: [
    { name: 'units', title: 'Units', options: { columns: 2 } },
  ],
  fields: [
    defineField({
      name: 'chartType',
      title: 'Chart type',
      type: 'string',
      options: {
        list: CHART_TYPE_NAMES.map((value) => ({ title: CHART_TYPE_LABELS[value], value })),
        layout: 'radio',
        direction: 'horizontal',
      },
      validation: (Rule) => Rule.required().error('Choose a chart type.'),
    }),
    defineField({
      name: 'title',
      title: 'Title',
      type: 'string',
      description: 'The caption above the chart.',
      validation: (Rule) => Rule.required().error('Give the chart a title.'),
    }),
    defineField({
      name: 'takeaway',
      title: 'Key message',
      type: 'text',
      rows: 2,
      description: 'Optional. One sentence: what the reader should see in the chart.',
    }),
    defineField({
      name: 'data',
      title: 'Data',
      type: 'text',
      description: 'Paste from Excel or Google Sheets, or type with commas: column names in the first row, labels in the first column. JSON works too.',
      components: { input: ChartDataInput },
      validation: (Rule) =>
        Rule.custom((_value, context) => {
          const problems = chartDataProblems(context.parent as ChartValue | undefined)
          const listed = problems.slice(0, MAX_LISTED_ERRORS)
          const more = problems.length - listed.length

          return problems.length
            ? [...listed, ...(more > 0 ? [`And ${more} more.`] : [])].map((message) => ({ message }))
            : true
        }),
    }),
    defineField({
      name: 'prefix',
      title: 'Text before each value',
      type: 'string',
      fieldset: 'units',
      description: 'For example "US$".',
    }),
    defineField({
      name: 'suffix',
      title: 'Text after each value',
      type: 'string',
      fieldset: 'units',
      description: 'For example "%" or "bn".',
    }),
    defineField({
      name: 'max',
      title: 'Scale maximum',
      type: 'number',
      fieldset: 'units',
      description: 'The top of the gauge: 7 for a score out of 7. Empty means 100.',
      hidden: ({ parent }) => (parent as ChartValue | undefined)?.chartType !== 'gauge',
      validation: (Rule) =>
        Rule.custom((value) =>
          value === undefined || value > 0 ? true : 'The scale maximum must be a number above zero.',
        ),
    }),
    defineField({
      name: 'source',
      title: 'Source line',
      type: 'string',
      description: 'Optional. Shown under the chart, for example "ClearView survey of 120 family offices, 2025".',
    }),
    defineField({
      name: 'sourceText',
      title: 'Original text',
      type: 'text',
      rows: 3,
      readOnly: true,
      description: 'The text the table was built from by AI. Kept to check the figures against, not shown on the site.',
      hidden: ({ value }) => !value,
    }),
  ],
  preview: {
    select: { title: 'title', chartType: 'chartType', data: 'data', max: 'max' },
    prepare: ({ title, chartType, data, max }) => {
      const type = isChartTypeName(chartType) ? `${CHART_TYPE_LABELS[chartType]} chart` : 'No chart type'
      const parsed = parseChartData(data)
      const [problem] = !isChartTypeName(chartType)
        ? ['Choose a chart type']
        : chartDataProblems({ chartType, data, max })

      return {
        title: title || 'Untitled chart',
        subtitle: problem
          ? `Not shown on the site. ${problem}`
          : `${type} · ${parsed.ok ? describeChartTable(parsed.table) : ''}`,
        media: problem ? WarningOutlineIcon : BarChartIcon,
      }
    },
  },
})
