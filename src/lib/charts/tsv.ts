import type { ChartIssue, ChartRow, ChartTable } from './types'

type Delimiter = '\t' | ',' | ';'

export type TableParse = { ok: true; table: ChartTable } | { ok: false; errors: ChartIssue[] }

const POINT_DECIMAL = /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:e[+-]?\d+)?$|^\.\d+$/i
const COMMA_DECIMAL = /^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$|^,\d+$/

function detectDelimiter(text: string): Delimiter {
  if (text.includes('\t')) return '\t'

  const firstLine = (text.split(/\r?\n/).find((line) => line.trim()) ?? '').replace(/"(?:[^"]|"")*"/g, '')
  const semicolons = firstLine.split(';').length - 1

  return semicolons > 0 && semicolons >= firstLine.split(',').length - 1 ? ';' : ','
}

function splitCells(text: string, delimiter: Delimiter): string[][] {
  const lines: string[][] = []
  let line: string[] = []
  let cell = ''
  let quoted = false

  for (let index = 0; index < text.length; index++) {
    const char = text[index]

    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"'
        index++
      } else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"' && !cell.trim()) {
      quoted = true
      cell = ''
    } else if (char === delimiter) {
      line.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index++
      line.push(cell)
      lines.push(line)
      line = []
      cell = ''
    } else cell += char
  }
  line.push(cell)
  lines.push(line)

  return lines.map((cells) => cells.map((value) => value.trim()))
}

/** `1,234.5`, `12%`, `£1.2`, `(40)`, `−3`; with a semicolon delimiter `1.234,5` is tried first. Null when not a number. */
export function parseNumber(raw: string, commaDecimalFirst = false): number | null {
  let text = raw
    .replace(/\s/g, '')
    .replace(/−/g, '-')
    .replace(/[A-Z]{0,3}\p{Sc}/gu, '')
    .replace(/%(?=\)?$)/, '')
  const parenthesised = /^\(.+\)$/.test(text)

  if (parenthesised) text = text.slice(1, -1)

  const sign = /^[+-]/.test(text) ? text[0] : ''
  const digits = text.slice(sign.length)
  const readings = [
    () => (POINT_DECIMAL.test(digits) ? digits.replace(/,/g, '') : null),
    () => (COMMA_DECIMAL.test(digits) ? digits.replace(/\./g, '').replace(',', '.') : null),
  ]
  const normalised = (commaDecimalFirst ? readings.reverse() : readings).map((read) => read()).find((value) => value)

  if (!normalised || (parenthesised && sign)) return null

  const value = Number(normalised)

  return Number.isFinite(value) ? (parenthesised || sign === '-' ? -value : value) : null
}

/** Drops empty rows and columns, keeping the 1-based row and column numbers of what is left. */
function dropEmpty(lines: string[][]) {
  const rowIndexes = lines.flatMap((cells, index) => (cells.some(Boolean) ? [index] : []))
  const width = Math.max(0, ...rowIndexes.map((index) => lines[index].length))
  const columnIndexes = Array.from({ length: width }, (_, column) => column).filter((column) =>
    rowIndexes.some((row) => lines[row][column]),
  )

  return {
    cells: rowIndexes.map((row) => columnIndexes.map((column) => lines[row][column] ?? '')),
    rowNumbers: rowIndexes.map((index) => index + 1),
    columnNumbers: columnIndexes.map((index) => index + 1),
  }
}

const quote = (value: string) => (value ? ` ("${value}")` : '')

/**
 * Reads a grid of cells, already split into rows and columns. The first row is the series names unless it looks like
 * data: its first cell is filled and every other cell is a number that is not a whole year from 1900 to 2099. That
 * lets "label, value" pairs paste without a header, while a header of years stays a header.
 */
export function parseCells(lines: string[][], commaDecimal = false): TableParse {
  const { cells, rowNumbers, columnNumbers } = dropEmpty(lines.map((cells) => cells.map((cell) => cell.trim())))

  if (!cells.length) return { ok: false, errors: [{ path: 'rows', message: 'Paste a table first.' }] }
  if (cells[0].length < 2)
    return {
      ok: false,
      errors: [{ path: 'series', message: 'Paste at least two columns: labels first, then numbers.' }],
    }

  const [first] = cells
  const firstValues = first.slice(1)
  const headerless =
    Boolean(first[0]) &&
    firstValues.every((cell) => parseNumber(cell, commaDecimal) !== null) &&
    !firstValues.every((cell) => /^(?:19|20)\d{2}$/.test(cell))
  const series = headerless
    ? firstValues.map((_, index) => (firstValues.length === 1 ? 'Value' : `Series ${index + 1}`))
    : firstValues
  const bodyStart = headerless ? 0 : 1
  const errors: ChartIssue[] = []
  const rows: ChartRow[] = cells.slice(bodyStart).map(([label, ...values], rowIndex) => ({
    label,
    values: values.map((cell, column) => {
      const value = parseNumber(cell, commaDecimal)
      const where = `Row ${rowNumbers[rowIndex + bodyStart]}${quote(label)}, column ${columnNumbers[column + 1]}${quote(series[column])}`

      if (value === null)
        errors.push({
          path: `rows[${rowIndex}].values[${column}]`,
          message: cell ? `${where}: "${cell}" is not a number.` : `${where} is empty. Enter a number.`,
        })
      return value ?? 0
    }),
  }))

  return errors.length ? { ok: false, errors } : { ok: true, table: { series, rows } }
}

/** Reads a range pasted from Excel or Google Sheets, or text separated by commas or semicolons (`parseCells`). */
export function parseTable(text: string): TableParse {
  const delimiter = detectDelimiter(text)

  return parseCells(splitCells(text.replace(/^\uFEFF/, ''), delimiter), delimiter === ';')
}

const tsvCell = (value: string) => (/[\t\r\n"]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value)

/** The table as TSV, header row first with an empty corner cell; `parseTable` reads it back unchanged. */
export const formatTable = (table: ChartTable): string =>
  [['', ...table.series], ...table.rows.map((row) => [row.label, ...row.values.map(String)])]
    .map((cells) => cells.map(tsvCell).join('\t'))
    .join('\n')
