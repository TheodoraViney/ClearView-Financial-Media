import { describe, expect, test } from 'bun:test'

import { checkChart } from '@/lib/charts/check'
import { parseChartData } from '@/lib/charts/data'
import { CHART_SOURCE_MAX_CHARS, CHART_SOURCE_MIN_CHARS } from '@/lib/charts/generation'
import { CHART_TYPE_NAMES } from '@/lib/charts/types'

import { dataState, exampleData, isBlank, planDataWrite, sourceTextState, typeSuggestion } from './chart-input-model'

const table = {
  series: ['2024', '2025'],
  rows: [
    { label: 'Europe', values: [12, 15] },
    { label: 'Asia', values: [8, 11] },
  ],
}

const PARAGRAPH = 'Europe grew from 12% in 2024 to 15% in 2025, Asia from 8% to 11%.'

describe('planDataWrite', () => {
  test('writes the table as comma separated text and keeps the paragraph', () => {
    const { values } = planDataWrite({ chartType: 'bar' }, table, PARAGRAPH)

    expect(values.data).toBe(',2024,2025\nEurope,12,15\nAsia,8,11')
    expect(values.sourceText).toBe(PARAGRAPH)
    expect(parseChartData(values.data)).toEqual({ ok: true, table })
  })

  test('suggests the chart type from the shape when the type is empty', () => {
    const { values, filled } = planDataWrite({}, table, PARAGRAPH)

    expect(values.chartType).toBe('barGrouped')
    expect(filled).toEqual(['chartType'])
  })

  test('treats a blank chart type as empty', () => {
    expect(planDataWrite({ chartType: '  ' }, table, PARAGRAPH).values.chartType).toBe('barGrouped')
    expect(planDataWrite({ chartType: null }, table, PARAGRAPH).values.chartType).toBe('barGrouped')
  })

  test('never changes a chart type the editor chose', () => {
    const { values, filled } = planDataWrite({ chartType: 'line' }, table, PARAGRAPH, { chartType: 'pie' })

    expect('chartType' in values).toBe(false)
    expect(filled).toEqual([])
  })

  test('prefers the given chart type over the shape when the type is empty', () => {
    expect(planDataWrite({}, table, PARAGRAPH, { chartType: 'barStacked' }).values.chartType).toBe('barStacked')
  })

  test('fills only the empty suggested fields', () => {
    const { values, filled } = planDataWrite(
      { chartType: 'bar', title: 'Kept title', prefix: '', suffix: null },
      table,
      PARAGRAPH,
      { chartType: 'pie', title: 'New title', takeaway: 'Asia grew.', prefix: 'US$', suffix: 'bn' },
    )

    expect(values).toMatchObject({ takeaway: 'Asia grew.', prefix: 'US$', suffix: 'bn' })
    expect('title' in values).toBe(false)
    expect('chartType' in values).toBe(false)
    expect(filled).toEqual(['takeaway', 'prefix', 'suffix'])
  })

  test('skips empty or missing suggestions', () => {
    const { values, filled } = planDataWrite({ chartType: 'bar' }, table, PARAGRAPH, { title: null, takeaway: ' ' })

    expect(Object.keys(values).sort()).toEqual(['data', 'sourceText'])
    expect(filled).toEqual([])
  })
})

describe('dataState', () => {
  test('an empty or blank field is empty', () => {
    expect(dataState(undefined)).toEqual({ kind: 'empty' })
    expect(dataState({ data: ' \n ' })).toEqual({ kind: 'empty' })
  })

  test('a table that passes its chart type has no problems', () => {
    expect(dataState({ chartType: 'barGrouped', data: ',2024,2025\nEurope,12,15\nAsia,8,11' })).toEqual({
      kind: 'table',
      table,
      problems: [],
    })
  })

  test('a table the chart type refuses lists the problems', () => {
    const state = dataState({ chartType: 'pie', data: ',2024,2025\nEurope,12,15\nAsia,8,11' })

    expect(state.kind).toBe('table')
    if (state.kind === 'table') expect(state.problems).toEqual([{ path: 'series', message: 'A pie chart takes one column of values.' }])
  })

  test('a paragraph is text, offered to the AI', () => {
    const state = dataState({ data: PARAGRAPH })

    expect(state.kind).toBe('text')
    if (state.kind === 'text') expect(state.text).toBe(PARAGRAPH)
  })

  test('a paragraph over several lines with a stray figure is text too', () => {
    expect(dataState({ data: 'Equities 42\nBonds 28' }).kind).toBe('text')
  })

  test('a pasted range with an error is invalid, not text', () => {
    const state = dataState({ data: '\t2025\nEquities\t42\nCash\t12a' })

    expect(state.kind).toBe('invalid')
    if (state.kind === 'invalid') expect(state.errors[0].message).toBe('Row 3 ("Cash"), column 2 ("2025"): "12a" is not a number.')
  })

  test('broken JSON is invalid, not text', () => {
    expect(dataState({ data: '{"series": [' }).kind).toBe('invalid')
  })
})

describe('typeSuggestion', () => {
  test('suggests from the shape only while the chart type is empty', () => {
    const chart = { data: ',2024,2025\nEurope,12,15\nAsia,8,11' }

    expect(typeSuggestion(chart, dataState(chart))).toBe('barGrouped')
    expect(typeSuggestion({ ...chart, chartType: 'line' }, dataState({ ...chart, chartType: 'line' }))).toBeNull()
  })

  test('suggests nothing without a table', () => {
    expect(typeSuggestion({}, dataState({}))).toBeNull()
    expect(typeSuggestion({ data: PARAGRAPH }, dataState({ data: PARAGRAPH }))).toBeNull()
  })
})

describe('exampleData', () => {
  test.each(CHART_TYPE_NAMES)('the %s example reads back and passes its check', (type) => {
    const parsed = parseChartData(exampleData(type))

    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(checkChart(type, parsed.table).ok).toBe(true)
  })
})

describe('sourceTextState', () => {
  test('refuses text shorter than the minimum, trimmed', () => {
    const state = sourceTextState(`  ${'x'.repeat(CHART_SOURCE_MIN_CHARS - 1)}  `)

    expect(state.ok).toBe(false)
    if (!state.ok) expect(state.reason).toContain(`at least ${CHART_SOURCE_MIN_CHARS} characters`)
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

test('isBlank', () => {
  expect([undefined, null, '', '  '].every(isBlank)).toBe(true)
  expect([0, 'a', false].some(isBlank)).toBe(false)
})
