import { describe, expect, test } from 'bun:test'

import { checkChart } from '@/lib/charts/check'
import { CHART_SOURCE_MAX_CHARS, CHART_SOURCE_MIN_CHARS } from '@/lib/charts/generation'
import { parseTable } from '@/lib/charts/tsv'

import {
  describeIssuePath,
  hasData,
  isBlank,
  planDataWrite,
  randomKey,
  sourceTextState,
  storedTable,
  storedTableText,
} from './chart-input-model'

const table = {
  series: ['2024', '2025'],
  rows: [
    { label: 'Europe', values: [12, 15] },
    { label: 'Asia', values: [8, 11] },
  ],
}

const keys = () => {
  let next = 0

  return () => `k${next++}`
}

describe('planDataWrite', () => {
  test('writes series and keyed chartRow rows', () => {
    const { values } = planDataWrite({ chartType: 'bar' }, table, {}, keys())

    expect(values.series).toEqual(['2024', '2025'])
    expect(values.rows).toEqual([
      { _type: 'chartRow', _key: 'k0', label: 'Europe', values: [12, 15] },
      { _type: 'chartRow', _key: 'k1', label: 'Asia', values: [8, 11] },
    ])
  })

  test('does not share arrays with the table it was given', () => {
    const { values } = planDataWrite({}, table, {}, keys())

    expect(values.series).not.toBe(table.series)
    expect(values.rows[0].values).not.toBe(table.rows[0].values)
  })

  test('suggests the chart type from the shape when the type is empty', () => {
    const { values, filled } = planDataWrite({}, table, {}, keys())

    expect(values.chartType).toBe('barGrouped')
    expect(filled).toEqual(['chartType'])
  })

  test('treats a blank chart type as empty', () => {
    expect(planDataWrite({ chartType: '  ' }, table, {}, keys()).values.chartType).toBe('barGrouped')
    expect(planDataWrite({ chartType: null }, table, {}, keys()).values.chartType).toBe('barGrouped')
  })

  test('never changes a chart type the editor chose', () => {
    const { values, filled } = planDataWrite({ chartType: 'line' }, table, { chartType: 'pie' }, keys())

    expect('chartType' in values).toBe(false)
    expect(filled).toEqual([])
  })

  test('prefers the given chart type over the shape when the type is empty', () => {
    expect(planDataWrite({}, table, { chartType: 'barStacked' }, keys()).values.chartType).toBe('barStacked')
  })

  test('fills only the empty suggested fields', () => {
    const { values, filled } = planDataWrite(
      { chartType: 'bar', title: 'Kept title', prefix: '', suffix: null },
      table,
      { chartType: 'pie', title: 'New title', takeaway: 'Asia grew.', prefix: 'US$', suffix: 'bn' },
      keys(),
    )

    expect(values).toMatchObject({ takeaway: 'Asia grew.', prefix: 'US$', suffix: 'bn' })
    expect('title' in values).toBe(false)
    expect('chartType' in values).toBe(false)
    expect(filled).toEqual(['takeaway', 'prefix', 'suffix'])
  })

  test('skips empty or missing suggestions', () => {
    const { values, filled } = planDataWrite({ chartType: 'bar' }, table, { title: null, takeaway: ' ' }, keys())

    expect(Object.keys(values).sort()).toEqual(['rows', 'series'])
    expect(filled).toEqual([])
  })

  test('a written chart passes checkChart', () => {
    const parsed = parseTable('Region\tShare\nEurope\t60\nAsia\t40')

    if (!parsed.ok) throw new Error('fixture does not parse')

    const { values } = planDataWrite({}, parsed.table, {}, keys())

    expect(values.chartType).toBe('pie')
    expect(checkChart(values.chartType, storedTable(values)).ok).toBe(true)
  })
})

describe('storedTableText', () => {
  test('round-trips through parseTable', () => {
    const text = storedTableText({
      series: table.series,
      rows: table.rows.map((row, index) => ({ _key: `r${index}`, ...row })),
    })

    expect(text).toBe('\t2024\t2025\nEurope\t12\t15\nAsia\t8\t11')
    expect(parseTable(text)).toEqual({ ok: true, table })
  })

  test('writes a missing value as an empty cell, which parseTable names', () => {
    const text = storedTableText({ series: ['A', 'B'], rows: [{ label: 'One', values: [1, null] }, null] })

    expect(text).toBe('\tA\tB\nOne\t1\t\n')

    const parsed = parseTable(text)

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) expect(parsed.errors[0].path).toBe('rows[0].values[1]')
  })

  test('an empty chart is an empty corner cell', () => {
    expect(storedTableText(undefined)).toBe('')
  })
})

describe('storedTable', () => {
  test('keeps missing parts for checkChart to name', () => {
    const result = checkChart('bar', storedTable({ series: ['Share'], rows: [{ label: 'One' }] }))

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors.map((error) => error.path)).toContain('rows[0].values')
  })
})

describe('sourceTextState', () => {
  test('asks for text when Source data is empty', () => {
    expect(sourceTextState(undefined)).toEqual({
      ok: false,
      reason: 'Paste the paragraph that states the figures into Source data above first.',
    })
  })

  test('refuses text shorter than the minimum, trimmed', () => {
    const state = sourceTextState(`  ${'x'.repeat(CHART_SOURCE_MIN_CHARS - 1)}  `)

    expect(state.ok).toBe(false)
    if (!state.ok) expect(state.reason).toContain(`${CHART_SOURCE_MIN_CHARS - 1} characters`)
  })

  test('refuses text longer than the maximum', () => {
    const state = sourceTextState('x'.repeat(CHART_SOURCE_MAX_CHARS + 1))

    expect(state.ok).toBe(false)
    if (!state.ok) expect(state.reason).toContain('20,001 characters')
  })

  test('accepts text at both limits and trims it', () => {
    expect(sourceTextState(` ${'x'.repeat(CHART_SOURCE_MIN_CHARS)} `)).toEqual({
      ok: true,
      text: 'x'.repeat(CHART_SOURCE_MIN_CHARS),
    })
    expect(sourceTextState('x'.repeat(CHART_SOURCE_MAX_CHARS)).ok).toBe(true)
  })
})

describe('describeIssuePath', () => {
  test.each([
    ['rows[2].values[1]', 'Row 3, value 2'],
    ['rows[0].values', 'Row 1, values'],
    ['rows[4].label', 'Row 5, label'],
    ['rows[1]', 'Row 2'],
    ['rows', 'Rows'],
    ['series[1]', 'Series 2'],
    ['series', 'Series'],
    ['chartType', 'Chart type'],
    ['max', 'Scale maximum'],
    ['prefix', 'Before each value'],
    ['', 'Chart'],
    ['something.else', 'something.else'],
  ])('%s', (path, expected) => {
    expect(describeIssuePath(path)).toBe(expected)
  })
})

describe('helpers', () => {
  test('isBlank', () => {
    expect([undefined, null, '', '  '].every(isBlank)).toBe(true)
    expect([0, 'a', false].some(isBlank)).toBe(false)
  })

  test('hasData', () => {
    expect(hasData(undefined)).toBe(false)
    expect(hasData({ series: [], rows: [] })).toBe(false)
    expect(hasData({ series: ['A'] })).toBe(true)
  })

  test('randomKey is 12 hex characters and varies', () => {
    expect(randomKey()).toMatch(/^[0-9a-f]{12}$/)
    expect(randomKey()).not.toBe(randomKey())
  })
})
