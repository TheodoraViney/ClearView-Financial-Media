import { describe, expect, test } from 'bun:test'
import { checkChart } from './check'
import { chartIssueText, describeChartTable, formatChartData, looksLikeJson, parseChartData } from './data'
import { CHART_TYPES } from './registry'
import { CHART_TYPE_NAMES } from './types'

const grouped = {
  series: ['2025', '2026'],
  rows: [
    { label: 'Equities', values: [42, 44] },
    { label: 'Fixed income', values: [28, 25] },
  ],
}

const tableOf = (text: string) => {
  const result = parseChartData(text)

  if (!result.ok) throw new Error(JSON.stringify(result.errors))
  return result.table
}

const errorsOf = (text: string) => {
  const result = parseChartData(text)

  if (result.ok) throw new Error('parsed')
  return result.errors
}

describe('parseChartData: text', () => {
  test('reads a range pasted from a spreadsheet', () => {
    expect(tableOf('\t2025\t2026\nEquities\t42\t44\nFixed income\t28\t25')).toEqual(grouped)
  })

  test('reads comma separated text', () => {
    expect(tableOf(',2025,2026\nEquities,42,44\nFixed income,28,25')).toEqual(grouped)
  })

  test('reads semicolon separated text with decimal commas', () => {
    expect(tableOf(';Share\nEquities;42,5\nBonds;28')).toEqual({
      series: ['Share'],
      rows: [
        { label: 'Equities', values: [42.5] },
        { label: 'Bonds', values: [28] },
      ],
    })
  })

  test('ignores a byte order mark and surrounding blank lines', () => {
    expect(tableOf('﻿\n\n,2025,2026\nEquities,42,44\nFixed income,28,25\n\n')).toEqual(grouped)
  })

  test('names a cell that is not a number by row and column', () => {
    expect(errorsOf(',2025\nEquities,42\nCash,12a')).toEqual([
      { path: 'rows[1].values[0]', message: 'Row 3 ("Cash"), column 2 ("2025"): "12a" is not a number.' },
    ])
  })

  test('an empty field asks for data', () => {
    expect(errorsOf('  \n ')).toEqual([{ path: 'data', message: 'Paste the chart data first.' }])
    expect(parseChartData(null)).toEqual({ ok: false, errors: [{ path: 'data', message: 'Paste the chart data first.' }] })
  })

  test('a single column asks for numbers beside the labels', () => {
    expect(errorsOf('Equities\nBonds')).toEqual([
      { path: 'series', message: 'Paste at least two columns: labels first, then numbers.' },
    ])
  })
})

describe('parseChartData: JSON', () => {
  test('reads the series and rows shape', () => {
    expect(
      tableOf('{"series":["2025","2026"],"rows":[{"label":"Equities","values":[42,44]},{"label":"Fixed income","values":[28,25]}]}'),
    ).toEqual(grouped)
  })

  test('reads a list of row objects, the first key being the label', () => {
    expect(tableOf('[{"label":"Equities","2025":42,"2026":44},{"label":"Fixed income","2025":28,"2026":25}]')).toEqual(grouped)
  })

  test('a list of row objects takes its label key from the first row, whatever its name', () => {
    expect(tableOf('[{"Asset class":"Equities","Share":"42%"},{"Asset class":"Bonds","Share":"1,028"}]')).toEqual({
      series: ['Share'],
      rows: [
        { label: 'Equities', values: [42] },
        { label: 'Bonds', values: [1028] },
      ],
    })
  })

  test('reads a list of lists with the column names first', () => {
    expect(tableOf('[["", "2025", "2026"], ["Equities", 42, 44], ["Fixed income", "28", 25]]')).toEqual(grouped)
  })

  test('numbers as strings are read like pasted cells', () => {
    expect(tableOf('{"series":["Share"],"rows":[{"label":"A","values":["12%"]},{"label":"B","values":["(3)"]}]}').rows).toEqual([
      { label: 'A', values: [12] },
      { label: 'B', values: [-3] },
    ])
  })

  test('invalid JSON says so', () => {
    const [error] = errorsOf('{"series": [')

    expect(error.path).toBe('data')
    expect(error.message).toStartWith('This looks like JSON but cannot be read: ')
  })

  test('JSON without a table names the accepted shapes', () => {
    for (const text of ['[]', '[1, 2]', '{"rows": []}']) {
      const [error] = errorsOf(text)

      expect(error.message).toContain('{"series": [...]')
    }
  })

  test('a value that is not a number names its row and column', () => {
    expect(errorsOf('[{"label":"Equities","2025":42},{"label":"Cash","2025":"12a"}]')).toEqual([
      { path: 'rows[1].values[0]', message: 'Row 2 ("Cash"), column "2025": "12a" is not a number.' },
    ])
  })

  test('a row object without a column of the others has no value', () => {
    expect(errorsOf('[{"label":"Equities","2025":42,"2026":44},{"label":"Cash","2025":12}]')).toEqual([
      { path: 'rows[1].values[1]', message: 'Row 2 ("Cash"), column "2026" has no value. Enter a number.' },
    ])
  })

  test('a row without a values list says so', () => {
    expect(errorsOf('{"series":["A"],"rows":[{"label":"One"}]}')).toEqual([
      { path: 'rows[0].values', message: 'Row 1 ("One") needs "values" as a list of numbers.' },
    ])
  })

  test('a non-number value in the series and rows shape names it', () => {
    expect(errorsOf('{"series":["A"],"rows":[{"label":"One","values":[true]}]}')).toEqual([
      { path: 'rows[0].values[0]', message: 'Row 1 ("One"), value 1: true is not a number.' },
    ])
  })

  test('detects JSON by its first character', () => {
    expect(looksLikeJson('  [1]')).toBe(true)
    expect(looksLikeJson('{}')).toBe(true)
    expect(looksLikeJson(',2025')).toBe(false)
  })
})

describe('formatChartData', () => {
  test('writes comma separated text that reads back unchanged', () => {
    expect(formatChartData(grouped)).toBe(',2025,2026\nEquities,42,44\nFixed income,28,25')
    expect(tableOf(formatChartData(grouped))).toEqual(grouped)
  })

  test('quotes a label that holds a comma or a quote, and writes plain numbers', () => {
    const table = {
      series: ['Share, %'],
      rows: [
        { label: 'Asia, ex Japan', values: [1234.5] },
        { label: 'The "big" four', values: [-3] },
      ],
    }

    expect(formatChartData(table)).toBe(',"Share, %"\n"Asia, ex Japan",1234.5\n"The ""big"" four",-3')
    expect(tableOf(formatChartData(table))).toEqual(table)
  })

  test.each(CHART_TYPE_NAMES)('the %s example round-trips and passes its check', (type) => {
    const { table, options } = CHART_TYPES[type].example

    expect(tableOf(formatChartData(table))).toEqual(table)
    expect(checkChart(type, tableOf(formatChartData(table)), options).ok).toBe(true)
  })
})

describe('describeChartTable', () => {
  test('counts rows and names the columns', () => {
    expect(describeChartTable(grouped)).toBe('2 rows, 2 columns: 2025, 2026')
    expect(describeChartTable({ series: ['Share'], rows: [{ label: 'A', values: [1] }] })).toBe('1 row, 1 column: Share')
  })
})

describe('chartIssueText', () => {
  test('puts the row and its label before a value message', () => {
    expect(
      chartIssueText({ path: 'rows[0].values[0]', message: 'A gauge value must be between 0 and 100.' }, {
        series: ['Share'],
        rows: [{ label: 'Use AI', values: [140] }],
      }),
    ).toBe('Row 1 (Use AI): A gauge value must be between 0 and 100.')
  })

  test('keeps a message that names its row already', () => {
    const message = 'Row 3 ("Cash"), column 2 ("2025"): "12a" is not a number.'

    expect(chartIssueText({ path: 'rows[1].values[0]', message })).toBe(message)
  })

  test('names the column of a column message', () => {
    expect(chartIssueText({ path: 'series[1]', message: 'Every column needs a name in the first row.' })).toBe(
      'Column 2: Every column needs a name in the first row.',
    )
  })

  test('keeps a chart-level message as it is', () => {
    expect(chartIssueText({ path: 'series', message: 'A pie chart takes one column of values.' })).toBe(
      'A pie chart takes one column of values.',
    )
  })
})
