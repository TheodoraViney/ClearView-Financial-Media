import { describe, expect, test } from 'bun:test'
import { checkChart } from './check'
import { CHART_TYPES } from './registry'
import { CHART_TYPE_NAMES, type ChartTable, type ChartTypeName } from './types'

const table = (series: string[], values: number[][]): ChartTable => ({
  series,
  rows: values.map((row, index) => ({ label: `Row ${index + 1}`, values: row })),
})

const errorsOf = (type: unknown, input: unknown, options?: { max?: number | null }) => {
  const result = checkChart(type, input, options)

  return result.ok ? [] : result.errors
}

describe('registry examples', () => {
  test.each([...CHART_TYPE_NAMES])('%s example passes', (type) => {
    const { example } = CHART_TYPES[type]

    expect(checkChart(type, example.table, example.options)).toEqual({ ok: true, table: example.table })
  })
})

describe('one below each minimum', () => {
  const cases: [ChartTypeName, ChartTable, string, string][] = [
    [
      'bar',
      table(
        ['A', 'B'],
        [
          [1, 2],
          [3, 4],
        ],
      ),
      'series',
      'A bar chart takes one column of values.',
    ],
    ['bar', table(['A'], [[1]]), 'rows', 'A bar chart takes at least 2 rows.'],
    ['barGrouped', table(['A'], [[1], [2]]), 'series', 'A grouped bar chart takes at least 2 columns of values.'],
    ['barGrouped', table(['A', 'B'], [[1, 2]]), 'rows', 'A grouped bar chart takes at least 2 rows.'],
    ['barStacked', table(['A'], [[1], [2]]), 'series', 'A stacked bar chart takes at least 2 columns of values.'],
    ['barStacked', table(['A', 'B'], [[1, 2]]), 'rows', 'A stacked bar chart takes at least 2 rows.'],
    ['line', table(['A'], [[1]]), 'rows', 'A line chart takes at least 2 rows.'],
    [
      'pie',
      table(
        ['A', 'B'],
        [
          [1, 2],
          [3, 4],
        ],
      ),
      'series',
      'A pie chart takes one column of values.',
    ],
    ['pie', table(['A'], [[1]]), 'rows', 'A pie chart takes at least 2 rows.'],
    ['pie', table(['A'], [[5], [-1]]), 'rows[1].values[0]', 'A pie chart cannot show negative values.'],
    ['pie', table(['A'], [[0], [0]]), 'rows', 'A pie chart needs at least one value above zero.'],
    ['gauge', table(['A', 'B'], [[1, 2]]), 'series', 'A gauge takes one column of values.'],
    ['gauge', table(['A'], []), 'rows', 'A gauge takes 1 or 2 rows.'],
    ['gauge', table(['A'], [[1], [2], [3]]), 'rows', 'A gauge takes 1 or 2 rows.'],
    ['gauge', table(['A'], [[-1]]), 'rows[0].values[0]', 'A gauge value must be between 0 and 100.'],
    ['gauge', table(['A'], [[101]]), 'rows[0].values[0]', 'A gauge value must be between 0 and 100.'],
  ]

  test.each(cases)('%s fails at %#', (type, input, path, message) => {
    expect(errorsOf(type, input)).toEqual([{ path, message }])
  })

  test('every type needs a series', () => {
    for (const type of CHART_TYPE_NAMES)
      expect(errorsOf(type, table([], [[], []]))).toEqual([{ path: 'series', message: 'Add at least one column of values.' }])
  })

  test('the line chart takes one series', () => {
    expect(checkChart('line', table(['A'], [[1], [2]])).ok).toBe(true)
  })

  test('bar and line take negative values', () => {
    expect(checkChart('bar', table(['A'], [[-1], [2]])).ok).toBe(true)
    expect(checkChart('line', table(['A'], [[-1], [-2]])).ok).toBe(true)
  })

  test('the gauge scale follows options.max', () => {
    expect(checkChart('gauge', table(['A'], [[150]]), { max: 200 }).ok).toBe(true)
    expect(checkChart('gauge', table(['A'], [[150]]), { max: null }).ok).toBe(false)
    expect(errorsOf('gauge', table(['A'], [[1500]]), { max: 1000 })).toEqual([
      { path: 'rows[0].values[0]', message: 'A gauge value must be between 0 and 1,000.' },
    ])
    expect(errorsOf('gauge', table(['A'], [[50]]), { max: 0 })).toEqual([
      { path: 'max', message: 'The scale maximum must be a number above zero.' },
    ])
  })
})

describe('shared shape', () => {
  test('rows need a label and one value per series', () => {
    expect(
      errorsOf('barGrouped', {
        series: ['A', 'B'],
        rows: [
          { label: '  ', values: [1, 2] },
          { label: 'Two', values: [1] },
        ],
      }),
    ).toEqual([
      { path: 'rows[0].label', message: 'Every row needs a label.' },
      { path: 'rows[1].values', message: 'Row 2 ("Two") has 1 value. It needs 2, one per column.' },
    ])
  })

  test('series names and row labels are unique', () => {
    expect(
      errorsOf('barGrouped', {
        series: ['A', 'A '],
        rows: [
          { label: 'One', values: [1, 2] },
          { label: 'One', values: [3, 4] },
        ],
      }),
    ).toEqual([
      { path: 'series[1]', message: 'There are two columns called "A". Give each a different name.' },
      { path: 'rows[1].label', message: 'There are two rows called "One". Give each a different label.' },
    ])
  })

  test('Sanity data is trimmed and stripped of keys', () => {
    const result = checkChart(
      'bar',
      {
        _type: 'chart',
        title: 'Ignored',
        series: [' Share '],
        rows: [
          { _key: 'a', _type: 'chartRow', label: ' One ', values: [1] },
          { _key: 'b', _type: 'chartRow', label: 'Two', values: [2] },
        ],
      },
      null,
    )

    expect(result).toEqual({
      ok: true,
      table: {
        series: ['Share'],
        rows: [
          { label: 'One', values: [1] },
          { label: 'Two', values: [2] },
        ],
      },
    })
  })
})

describe('loose input never throws', () => {
  test.each([
    ['null table', 'bar', null, [{ path: 'series', message: 'Add at least one column of values.' }]],
    ['undefined table', 'bar', undefined, [{ path: 'series', message: 'Add at least one column of values.' }]],
    ['a string table', 'bar', 'oops', [{ path: '', message: 'The chart has no data table.' }]],
    ['unknown type', 'sankey', table(['A'], [[1], [2]]), [{ path: 'chartType', message: 'Choose a chart type.' }]],
    [
      'missing type and table',
      null,
      {},
      [
        { path: 'chartType', message: 'Choose a chart type.' },
        { path: 'series', message: 'Add at least one column of values.' },
      ],
    ],
    [
      'null series name and null rows',
      'bar',
      { series: [null], rows: null },
      [{ path: 'series[0]', message: 'Every column needs a name in the first row.' }],
    ],
    [
      'ragged row and null values',
      'bar',
      {
        series: ['A'],
        rows: [
          { label: 'One', values: [1, 2] },
          { label: 'Two', values: null },
        ],
      },
      [
        { path: 'rows[0].values', message: 'Row 1 ("One") has 2 values. It needs 1, one per column.' },
        { path: 'rows[1].values', message: 'Row 2 ("Two") has 0 values. It needs 1, one per column.' },
      ],
    ],
    [
      'NaN, Infinity and a string value',
      'bar',
      {
        series: ['A'],
        rows: [
          { label: 'One', values: [NaN] },
          { label: 'Two', values: [Infinity] },
          { label: 'Three', values: ['3'] },
        ],
      },
      [
        { path: 'rows[0].values[0]', message: 'Each value must be a number.' },
        { path: 'rows[1].values[0]', message: 'Each value must be a number.' },
        { path: 'rows[2].values[0]', message: 'Each value must be a number.' },
      ],
    ],
    [
      'a row that is not an object',
      'bar',
      { series: ['A'], rows: [5] },
      [{ path: 'rows[0]', message: 'This row is not valid.' }],
    ],
  ])('%s', (_, type, input, errors) => {
    expect(() => checkChart(type, input)).not.toThrow()
    expect(errorsOf(type, input)).toEqual(errors)
  })

  test('an empty new chart asks for rows by type', () => {
    expect(errorsOf('bar', { series: ['A'] })).toEqual([
      { path: 'rows', message: 'A bar chart takes at least 2 rows.' },
    ])
  })
})
