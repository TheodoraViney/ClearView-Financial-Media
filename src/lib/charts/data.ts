import { parseCells, parseNumber, parseTable, type TableParse } from './tsv'
import type { ChartIssue, ChartRow, ChartTable } from './types'

const JSON_SHAPES =
  'Use {"series": [...], "rows": [{"label": ..., "values": [...]}]}, a list of rows such as [{"label": "Equities", "2025": 42}], or a list of lists with the column names first.'

const fail = (path: string, message: string): TableParse => ({ ok: false, errors: [{ path, message }] })

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '')

const quoted = (value: string) => (value ? ` ("${value}")` : '')

/** A JSON value as a number: a number, or a string `parseNumber` reads ("1,234", "12%"). */
function jsonNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim()) return parseNumber(value)
  return null
}

function readValue(value: unknown, where: string, path: string, errors: ChartIssue[]): number {
  const number = jsonNumber(value)

  if (number === null)
    errors.push({
      path,
      message:
        value === undefined || value === null || value === ''
          ? `${where} has no value. Enter a number.`
          : `${where}: ${JSON.stringify(value)} is not a number.`,
    })

  return number ?? 0
}

/** `{"series": [...], "rows": [{"label": ..., "values": [...]}]}`: the stored shape itself. */
function fromSeriesAndRows(json: Record<string, unknown>): TableParse {
  if (!Array.isArray(json.series) || !Array.isArray(json.rows))
    return fail('series', `The JSON needs both "series" and "rows" as lists. ${JSON_SHAPES}`)

  const series = json.series.map(text)
  const errors: ChartIssue[] = []
  const rows: ChartRow[] = json.rows.map((raw, index) => {
    const row = isRecord(raw) ? raw : {}
    const label = text(row.label)
    const values = Array.isArray(row.values) ? row.values : []

    if (!Array.isArray(row.values))
      errors.push({ path: `rows[${index}].values`, message: `Row ${index + 1}${quoted(label)} needs "values" as a list of numbers.` })

    return {
      label,
      values: values.map((value, column) =>
        readValue(value, `Row ${index + 1}${quoted(label)}, value ${column + 1}`, `rows[${index}].values[${column}]`, errors),
      ),
    }
  })

  return errors.length ? { ok: false, errors } : { ok: true, table: { series, rows } }
}

/**
 * The keys of each object in a top-level JSON list, in the order they are written. `Object.keys` cannot give it: it
 * puts integer-like keys such as "2025" first.
 */
function keysInSourceOrder(source: string): string[][] {
  const objects: string[][] = []
  let depth = 0

  for (let index = 0; index < source.length; index++) {
    const char = source[index]

    if (char === '"') {
      const start = index

      for (index++; index < source.length && source[index] !== '"'; index++) if (source[index] === '\\') index++

      const after = /^\s*:/.test(source.slice(index + 1, index + 40))

      if (depth === 2 && after) objects[objects.length - 1]?.push(JSON.parse(source.slice(start, index + 1)) as string)
    } else if (char === '{' || char === '[') {
      depth++
      if (depth === 2 && char === '{') objects.push([])
    } else if (char === '}' || char === ']') depth--
  }

  return objects
}

/** `[{"label": "Equities", "2025": 42, "2026": 44}]`: the first key of the first row is the label, every other key a column. */
function fromObjects(items: unknown[], source: string): TableParse {
  if (!items.every(isRecord)) return fail('rows', `Every row of the list must be an object, or every row a list. ${JSON_SHAPES}`)

  const keys = keysInSourceOrder(source)
  const [labelKey] = keys[0] ?? []

  if (labelKey === undefined) return fail('rows', 'The first row has no fields. Start it with the label, then one field per column.')

  const series = [...new Set(keys.flat())].filter((key) => key !== labelKey)
  const errors: ChartIssue[] = []
  const rows: ChartRow[] = items.map((item, index) => {
    const label = text(item[labelKey])

    return {
      label,
      values: series.map((name, column) =>
        readValue(item[name], `Row ${index + 1}${quoted(label)}, column "${name}"`, `rows[${index}].values[${column}]`, errors),
      ),
    }
  })

  return errors.length ? { ok: false, errors } : { ok: true, table: { series, rows } }
}

function fromJson(source: string): TableParse {
  let json: unknown

  try {
    json = JSON.parse(source)
  } catch (error) {
    const reason = error instanceof Error ? error.message.replace(/^JSON\.parse: /, '') : String(error)

    return fail('data', `This looks like JSON but cannot be read: ${reason}.`)
  }

  if (isRecord(json)) return fromSeriesAndRows(json)
  if (!Array.isArray(json) || json.length === 0) return fail('data', `This JSON holds no table. ${JSON_SHAPES}`)
  if (json.every(Array.isArray)) return parseCells((json as unknown[][]).map((row) => row.map(text)))

  return fromObjects(json, source)
}

/** Whether the text is meant as JSON: it starts with `{` or `[`. */
export const looksLikeJson = (source: string) => /^\s*[[{]/.test(source)

/**
 * A chart's data as the editor stores it, read into a table. Detected from the text itself:
 * - a range pasted from Excel or Google Sheets, or text separated by commas or semicolons (`parseTable`);
 * - JSON: `{"series": [...], "rows": [...]}`, a list of row objects whose first key is the label, or a list of lists
 *   with the column names first.
 * Errors are worded for the editor and name the row and column.
 */
export function parseChartData(source: string | null | undefined): TableParse {
  const text = source?.replace(/^\uFEFF/, '') ?? ''

  if (!text.trim()) return fail('data', 'Paste the chart data first.')

  return looksLikeJson(text) ? fromJson(text.trim()) : parseTable(text)
}

const csvCell = (value: string) => (/[",;\t\r\n]|^\s|\s$/.test(value) ? `"${value.replace(/"/g, '""')}"` : value)

/**
 * The table as comma separated text, the form the data field shows after a table is built for the editor: column
 * names first after an empty corner cell, then one line per row. Plain numbers, no thousands separators, so
 * `parseChartData` reads it back unchanged.
 */
export const formatChartData = (table: ChartTable): string =>
  [['', ...table.series], ...table.rows.map((row) => [row.label, ...row.values.map(String)])]
    .map((cells) => cells.map(csvCell).join(','))
    .join('\n')

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

/** "3 rows, 2 columns: 2025, 2026", the one-line summary under the data field. */
export const describeChartTable = (table: ChartTable): string =>
  `${plural(table.rows.length, 'row')}, ${plural(table.series.length, 'column')}: ${table.series.join(', ')}`

/**
 * A `checkChart` or `parseChartData` issue as one sentence for the editor. Messages that already name their row say it
 * themselves; a value-level message gets the row and its label in front: "Row 3 (Cash): ...".
 */
export function chartIssueText(issue: ChartIssue, table?: ChartTable | null): string {
  if (/^Row \d/.test(issue.message)) return issue.message

  const row = /^rows\[(\d+)\]/.exec(issue.path)

  if (row) {
    const index = Number(row[1])
    const label = table?.rows[index]?.label

    return `Row ${index + 1}${label ? ` (${label})` : ''}: ${issue.message}`
  }

  const column = /^series\[(\d+)\]$/.exec(issue.path)

  return column && !issue.message.startsWith('There are') ? `Column ${Number(column[1]) + 1}: ${issue.message}` : issue.message
}
