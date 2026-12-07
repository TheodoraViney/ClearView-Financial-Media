import { checkChart } from '@/lib/charts/check'
import { formatChartData, looksLikeJson, parseChartData } from '@/lib/charts/data'
import { CHART_SOURCE_MAX_CHARS, CHART_SOURCE_MIN_CHARS } from '@/lib/charts/generation'
import { CHART_TYPES } from '@/lib/charts/registry'
import { suggestChartType } from '@/lib/charts/suggest'
import { type ChartIssue, type ChartTable, type ChartTypeName, isChartTypeName } from '@/lib/charts/types'

/** A `chart` object as Studio holds it: any field may be missing or half-edited. */
export type StoredChart = {
  chartType?: string | null
  title?: string | null
  takeaway?: string | null
  source?: string | null
  prefix?: string | null
  suffix?: string | null
  max?: number | null
  data?: string | null
  sourceText?: string | null
}

/** Fields the input fills from a suggestion, and only while the editor has left them empty. */
export type SuggestedField = 'chartType' | 'prefix' | 'suffix' | 'title' | 'takeaway'

export type Suggestions = Partial<Record<SuggestedField, string | null>>

export type DataWrite = {
  values: { data: string; sourceText: string } & Partial<Record<SuggestedField, string>>
  filled: SuggestedField[]
}

const SUGGESTED_FIELDS: readonly SuggestedField[] = ['chartType', 'title', 'takeaway', 'prefix', 'suffix']

export const FIELD_TITLES: Record<SuggestedField, string> = {
  chartType: 'Chart type',
  title: 'Title',
  takeaway: 'Key message',
  prefix: 'Text before each value',
  suffix: 'Text after each value',
}

export const isBlank = (value: unknown) => value === undefined || value === null || (typeof value === 'string' && !value.trim())

/**
 * Everything one "build the table from this text" write sets: `data` as comma separated text, the paragraph it came
 * from in `sourceText`, and each suggested field only where the chart has nothing yet. A chart type the editor left
 * empty gets the suggestion, or else the type the table's shape suggests.
 */
export function planDataWrite(
  current: StoredChart | null | undefined,
  table: ChartTable,
  sourceText: string,
  suggestions: Suggestions = {},
): DataWrite {
  const values: DataWrite['values'] = { data: formatChartData(table), sourceText }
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

export const listFields = (fields: readonly SuggestedField[]) => fields.map((field) => FIELD_TITLES[field]).join(', ')

/**
 * What the data field holds, as the input shows it:
 * - `empty`: nothing yet; the input offers the chart type's example.
 * - `table`: a table that reads; `problems` are what the chart type refuses, empty when it can be drawn.
 * - `text`: words, not a table (no tab, not JSON, no row of figures); the input offers to build the table by AI.
 * - `invalid`: a table or JSON with errors.
 */
export type DataState =
  | { kind: 'empty' }
  | { kind: 'table'; table: ChartTable; problems: ChartIssue[] }
  | { kind: 'text'; text: string; errors: ChartIssue[] }
  | { kind: 'invalid'; errors: ChartIssue[] }

export function dataState(chart: StoredChart | null | undefined): DataState {
  const data = chart?.data ?? ''

  if (!data.trim()) return { kind: 'empty' }

  const parsed = parseChartData(data)
  const prose = !data.includes('\t') && !looksLikeJson(data)

  if (parsed.ok && (parsed.table.rows.length > 0 || !prose)) {
    const check = checkChart(chart?.chartType, parsed.table, { max: chart?.max ?? null })

    return { kind: 'table', table: parsed.table, problems: check.ok ? [] : check.errors }
  }

  const errors = parsed.ok ? [{ path: 'rows', message: 'There is no row of figures under the first line.' }] : parsed.errors

  return prose ? { kind: 'text', text: data.trim(), errors } : { kind: 'invalid', errors }
}

/** The chart type the table's shape suggests, offered only while the editor has not chosen one. */
export function typeSuggestion(chart: StoredChart | null | undefined, state: DataState): ChartTypeName | null {
  return state.kind === 'table' && state.table.rows.length > 0 && !isChartTypeName(chart?.chartType)
    ? suggestChartType(state.table)
    : null
}

/** The registry example of a chart type as the data field holds it. */
export const exampleData = (type: ChartTypeName): string => formatChartData(CHART_TYPES[type].example.table)

export type SourceTextState = { ok: true; text: string } | { ok: false; reason: string }

const count = (value: number) => value.toLocaleString('en-GB')

/** Whether "Build the table from this text" can run on the text in the data field, and the reason when it cannot. */
export function sourceTextState(text: string): SourceTextState {
  const trimmed = text.trim()

  if (trimmed.length < CHART_SOURCE_MIN_CHARS) {
    return {
      ok: false,
      reason: `To build the table by AI, paste the whole paragraph that states the figures (at least ${CHART_SOURCE_MIN_CHARS} characters).`,
    }
  }

  if (trimmed.length > CHART_SOURCE_MAX_CHARS) {
    return {
      ok: false,
      reason: `The text has ${count(trimmed.length)} characters, more than the ${count(CHART_SOURCE_MAX_CHARS)} one chart can use. Keep only the paragraph with this chart's figures.`,
    }
  }

  return { ok: true, text: trimmed }
}
