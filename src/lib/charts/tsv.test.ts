import { describe, expect, test } from 'bun:test'
import { checkChart } from './check'
import { CHART_TYPES } from './registry'
import { formatTable, parseNumber, parseTable } from './tsv'
import { CHART_TYPE_NAMES } from './types'

const tableOf = (text: string) => {
  const result = parseTable(text)

  if (!result.ok) throw new Error(JSON.stringify(result.errors))
  return result.table
}

describe('parseNumber', () => {
  test.each([
    ['1,234', 1234],
    ['1,234,567.89', 1234567.89],
    ['12.5%', 12.5],
    [' 12 % ', 12],
    ['£1,200', 1200],
    ['US$3.4', 3.4],
    ['€ 90', 90],
    ['1 234', 1234],
    ['1 234,5', 1234.5],
    ['−3.2', -3.2],
    ['-£40', -40],
    ['(1,234)', -1234],
    ['(12%)', -12],
    ['+7', 7],
    ['.5', 0.5],
    ['0', 0],
    ['1.234,56', 1234.56],
    ['12,5', 12.5],
    ['1e-7', 1e-7],
  ])('%p reads as %p', (raw, value) => {
    expect(parseNumber(raw)).toBe(value)
  })

  test('a semicolon CSV reads a lone comma as a decimal point first', () => {
    expect(parseNumber('1,234', true)).toBe(1.234)
    expect(parseNumber('1.234', true)).toBe(1234)
  })

  test.each(['', 'n/a', '-', '12abc', '1,2,3', '(-5)', '12%%', '1..2'])('%p is not a number', (raw) => {
    expect(parseNumber(raw)).toBeNull()
  })
})

describe('parseTable', () => {
  test('an Excel paste with thousands separators and percentages', () => {
    const paste = [
      'Region\tAUM 2024 (US$m)\tGrowth\tShare',
      'Switzerland\t2,410,000\t4.2%\t38%',
      'Singapore\t1,530,500\t−1.5%\t24%',
      'Hong Kong\t"1,210,000"\t(0.8%)\t19%',
      '\t\t\t',
      '',
    ].join('\r\n')

    expect(tableOf(paste)).toEqual({
      series: ['AUM 2024 (US$m)', 'Growth', 'Share'],
      rows: [
        { label: 'Switzerland', values: [2410000, 4.2, 38] },
        { label: 'Singapore', values: [1530500, -1.5, 24] },
        { label: 'Hong Kong', values: [1210000, -0.8, 19] },
      ],
    })
  })

  test('a Google Sheets paste with an empty corner and year headers', () => {
    expect(tableOf('\t2023\t2024\nEquities\t42\t45\nBonds\t28\t25')).toEqual({
      series: ['2023', '2024'],
      rows: [
        { label: 'Equities', values: [42, 45] },
        { label: 'Bonds', values: [28, 25] },
      ],
    })
  })

  test('a header of years with a filled corner stays a header', () => {
    expect(tableOf('Asset,2023,2024\nEquities,42,45').series).toEqual(['2023', '2024'])
  })

  test('comma CSV with quoted cells', () => {
    expect(tableOf('Firm,"Assets, US$bn"\n"Smith, Jones & Co","1,250"\n"Say ""hi"" Ltd",80\n')).toEqual({
      series: ['Assets, US$bn'],
      rows: [
        { label: 'Smith, Jones & Co', values: [1250] },
        { label: 'Say "hi" Ltd', values: [80] },
      ],
    })
  })

  test('semicolon CSV with decimal commas', () => {
    expect(tableOf('Region;Growth\nAsia;3,5\nEurope;1.200,25')).toEqual({
      series: ['Growth'],
      rows: [
        { label: 'Asia', values: [3.5] },
        { label: 'Europe', values: [1200.25] },
      ],
    })
  })

  test('label, value pairs with no header row', () => {
    expect(tableOf('Family office, 38%\nPrivate bank, 34%\nIndependent adviser, 28%')).toEqual({
      series: ['Value'],
      rows: [
        { label: 'Family office', values: [38] },
        { label: 'Private bank', values: [34] },
        { label: 'Independent adviser', values: [28] },
      ],
    })
  })

  test('several headerless series are numbered', () => {
    expect(tableOf('A\t1\t2\nB\t3\t4').series).toEqual(['Series 1', 'Series 2'])
  })

  test('empty rows and columns are dropped anywhere', () => {
    expect(tableOf('\n\t\t\tSeries\t\n\n\tOne\t\t1\t\n\tTwo\t\t2\t\t\n\n\n')).toEqual({
      series: ['Series'],
      rows: [
        { label: 'One', values: [1] },
        { label: 'Two', values: [2] },
      ],
    })
  })

  test('a cell that is not a number names its row and column', () => {
    expect(parseTable('Region\t2023\t2024\nEurope\t12\tn/a\nAsia\t\t9')).toEqual({
      ok: false,
      errors: [
        { path: 'rows[0].values[1]', message: 'Row 2 ("Europe"), column 3 ("2024"): "n/a" is not a number.' },
        { path: 'rows[1].values[0]', message: 'Row 3 ("Asia"), column 2 ("2023") is empty. Enter a number.' },
      ],
    })
  })

  test('row numbers count the rows as pasted, blank ones included', () => {
    const result = parseTable('Region\tValue\n\nEurope\tx')

    expect(result.ok ? [] : result.errors.map((error) => error.message)).toEqual([
      'Row 3 ("Europe"), column 2 ("Value"): "x" is not a number.',
    ])
  })

  test('nothing to read', () => {
    expect(parseTable(' \n\t\n')).toEqual({ ok: false, errors: [{ path: 'rows', message: 'Paste a table first.' }] })
    expect(parseTable('One\nTwo')).toEqual({
      ok: false,
      errors: [{ path: 'series', message: 'Paste at least two columns: labels first, then numbers.' }],
    })
  })

  test('a parsed paste goes straight into checkChart', () => {
    expect(checkChart('pie', tableOf('Yes\t60%\nNo\t40%')).ok).toBe(true)
  })
})

describe('formatTable', () => {
  test('writes TSV with an empty corner cell', () => {
    expect(formatTable({ series: ['A', 'B'], rows: [{ label: 'One', values: [1234.5, -2] }] })).toBe(
      '\tA\tB\nOne\t1234.5\t-2',
    )
  })

  test.each([...CHART_TYPE_NAMES])('the %s example round trips', (type) => {
    const { table } = CHART_TYPES[type].example

    expect(tableOf(formatTable(table))).toEqual(table)
  })

  test('awkward labels and numbers round trip', () => {
    const table = {
      series: ['2024', 'Say "hi"', 'Tab\there'],
      rows: [
        { label: 'Line\nbreak', values: [0.000001, -1234567.891, 1e21] },
        { label: '"Quoted"', values: [0, 12, -0.5] },
      ],
    }

    expect(tableOf(formatTable(table))).toEqual(table)
  })
})
