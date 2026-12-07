import { CHART_SOURCE_MAX_CHARS, CHART_SOURCE_MIN_CHARS } from '@/lib/charts/generation'
import { suggestChartType } from '@/lib/charts/suggest'
import { formatTable } from '@/lib/charts/tsv'
import type { ChartTable } from '@/lib/charts/types'

/** A `chart` object as Studio holds it: any field may be missing or half-edited. */
export type StoredChart = {
  chartType?: string | null
  title?: string | null
  takeaway?: string | null
  source?: string | null
  prefix?: string | null
  suffix?: string | null
  max?: number | null
  series?: (string | null)[] | null
  rows?: ({ _key?: string; label?: string | null; values?: (number | null)[] | null } | null)[] | null
  sourceText?: string | null
}

export type StoredRow = { _type: 'chartRow'; _key: string; label: string; values: number[] }

/** Fields the input fills from a suggestion, and only while the editor has left them empty. */
export type SuggestedField = 'chartType' | 'prefix' | 'suffix' | 'title' | 'takeaway'

export type Suggestions = Partial<Record<SuggestedField, string | null>>

export type DataWrite = {
  values: { series: string[]; rows: StoredRow[] } & Partial<Record<SuggestedField, string>>
  filled: SuggestedField[]
}

const SUGGESTED_FIELDS: readonly SuggestedField[] = ['chartType', 'title', 'takeaway', 'prefix', 'suffix']

export const FIELD_TITLES: Record<SuggestedField | 'series' | 'rows' | 'max' | 'source', string> = {
  chartType: 'Chart type',
  title: 'Title',
  takeaway: 'Takeaway',
  source: 'Source',
  prefix: 'Before each value',
  suffix: 'After each value',
  max: 'Scale maximum',
  series: 'Series',
  rows: 'Rows',
}

export const isBlank = (value: unknown) => value === undefined || value === null || (typeof value === 'string' && !value.trim())

export function randomKey(): string {
  const bytes = new Uint8Array(6)

  crypto.getRandomValues(bytes)

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Everything one data write sets: `series` and `rows` always, and each suggested field only where the chart has
 * nothing yet. A chart type the editor left empty gets the suggestion, or else the type the table's shape suggests.
 */
export function planDataWrite(
  current: StoredChart | null | undefined,
  table: ChartTable,
  suggestions: Suggestions = {},
  makeKey: () => string = randomKey,
): DataWrite {
  const values: DataWrite['values'] = {
    series: [...table.series],
    rows: table.rows.map((row) => ({ _type: 'chartRow', _key: makeKey(), label: row.label, values: [...row.values] })),
  }
  const filled: SuggestedField[] = []
  const proposals: Suggestions = { ...suggestions, chartType: suggestions.chartType || suggestChartType(table) }

  for (const field of SUGGESTED_FIELDS) {
    const proposal = proposals[field]

    if (isBlank(current?.[field]) && typeof proposal === 'string' && proposal.trim()) {
      values[field] = proposal
      filled.push(field)
    }
  }

  return { values, filled }
}

export const hasData = (chart: StoredChart | null | undefined) =>
  (chart?.series?.length ?? 0) > 0 || (chart?.rows?.length ?? 0) > 0

/** The chart's data in the shape `checkChart` and the renderers read. Missing parts stay missing for the check to name. */
export function storedTable(chart: StoredChart | null | undefined) {
  return {
    series: chart?.series ?? [],
    rows: (chart?.rows ?? []).map((row) => ({ label: row?.label, values: row?.values ?? [] })),
  }
}

/**
 * The chart's data as tab-separated text, the form `parseTable` reads back. A missing value goes in as an empty
 * string, which `formatTable` writes with String() as an empty cell.
 */
export function storedTableText(chart: StoredChart | null | undefined): string {
  const table = {
    series: (chart?.series ?? []).map((name) => name ?? ''),
    rows: (chart?.rows ?? []).map((row) => ({
      label: row?.label ?? '',
      values: (row?.values ?? []).map((value) => (typeof value === 'number' ? value : ('' as unknown as number))),
    })),
  }

  return formatTable(table)
}

export type SourceTextState = { ok: true; text: string } | { ok: false; reason: string }

const count = (value: number) => value.toLocaleString('en-GB')

/** Whether "Generate from text" can run on the chart's Source data, and the editor's reason when it cannot. */
export function sourceTextState(sourceText: string | null | undefined): SourceTextState {
  const text = sourceText?.trim() ?? ''

  if (text.length < CHART_SOURCE_MIN_CHARS) {
    return {
      ok: false,
      reason: text
        ? `Source data has ${count(text.length)} characters. Paste the paragraph that states the figures, at least ${CHART_SOURCE_MIN_CHARS} characters.`
        : 'Paste the paragraph that states the figures into Source data above first.',
    }
  }

  if (text.length > CHART_SOURCE_MAX_CHARS) {
    return {
      ok: false,
      reason: `Source data has ${count(text.length)} characters, more than the ${count(CHART_SOURCE_MAX_CHARS)} one chart can use. Keep only the paragraph or table with this chart's figures.`,
    }
  }

  return { ok: true, text }
}

/** A `checkChart` or `parseTable` path in the words of the form: `rows[2].values[1]` is "Row 3, value 2". */
export function describeIssuePath(path: string): string {
  const row = /^rows\[(\d+)\](?:\.(label|values)(?:\[(\d+)\])?)?$/.exec(path)

  if (row) {
    const [, index, field, column] = row
    const name = `Row ${Number(index) + 1}`

    if (field === 'label') return `${name}, label`
    if (column !== undefined) return `${name}, value ${Number(column) + 1}`
    if (field === 'values') return `${name}, values`
    return name
  }

  const series = /^series\[(\d+)\]$/.exec(path)

  if (series) return `Series ${Number(series[1]) + 1}`

  return path in FIELD_TITLES ? FIELD_TITLES[path as keyof typeof FIELD_TITLES] : path || 'Chart'
}

export const listFields = (fields: readonly SuggestedField[]) => fields.map((field) => FIELD_TITLES[field]).join(', ')
