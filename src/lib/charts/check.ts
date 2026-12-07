import { z } from 'zod'
import { toIssues } from './issues'
import { CHART_TYPES } from './registry'
import { isChartTypeName, type ChartCheck, type ChartCheckOptions, type ChartIssue } from './types'

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

const name = (message: string) =>
  z.preprocess(
    (value) => (typeof value === 'number' ? String(value) : (value ?? '')),
    z.string({ error: message }).trim().min(1, message),
  )

const list = <T extends z.ZodType>(item: T, message: string) =>
  z.preprocess((value) => value ?? [], z.array(item, { error: message }))

const VALUE_MESSAGE = 'Each value must be a number.'

// Not strict: Sanity array members carry `_key` and `_type`, which are stripped rather than rejected.
const tableSchema = z
  .preprocess(
    (value) => value ?? {},
    z.object(
      {
        series: list(name('Every column needs a name in the first row.'), 'The column names are not valid.').pipe(
          z.array(z.string()).min(1, 'Add at least one column of values.'),
        ),
        rows: list(
          z.object(
            {
              label: name('Every row needs a label.'),
              values: list(z.number({ error: VALUE_MESSAGE }), VALUE_MESSAGE),
            },
            { error: 'This row is not valid.' },
          ),
          'The rows list is not valid.',
        ),
      },
      { error: 'The chart has no data table.' },
    ),
  )
  .superRefine(({ series, rows }, ctx) => {
    series.forEach((value, index) => {
      if (series.indexOf(value) !== index)
        ctx.addIssue({
          code: 'custom',
          path: ['series', index],
          message: `There are two columns called "${value}". Give each a different name.`,
        })
    })
    rows.forEach((row, index) => {
      if (row.values.length !== series.length)
        ctx.addIssue({
          code: 'custom',
          path: ['rows', index, 'values'],
          message: `Row ${index + 1} ("${row.label}") has ${plural(row.values.length, 'value')}. It needs ${series.length}, one per column.`,
        })
      if (rows.findIndex((other) => other.label === row.label) !== index)
        ctx.addIssue({
          code: 'custom',
          path: ['rows', index, 'label'],
          message: `There are two rows called "${row.label}". Give each a different label.`,
        })
    })
  })

const fail = (errors: ChartIssue[]): ChartCheck => ({ ok: false, errors })

/** The one gate for a chart: Studio validation, the AI answer and both renderers call it. Never throws. */
export function checkChart(type: unknown, table: unknown, options?: ChartCheckOptions | null): ChartCheck {
  const typeIssues = isChartTypeName(type) ? [] : [{ path: 'chartType', message: 'Choose a chart type.' }]
  const parsed = tableSchema.safeParse(table)

  if (!parsed.success) return fail([...typeIssues, ...toIssues(parsed.error)])
  if (!isChartTypeName(type)) return fail(typeIssues)

  const errors = CHART_TYPES[type].check(parsed.data, options ?? {})

  return errors.length ? fail(errors) : { ok: true, table: parsed.data }
}
