import type { ChartTable, ChartTypeName } from './types'

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?'

const TIME_LABELS = [
  /^(?:(?:FY|H[12]|Q[1-4])[\s-]?)?(?:19|20)\d{2}(?:[/-]\d{2}(?:-\d{2})?)?(?:[\s-]?(?:H[12]|Q[1-4]))?$/i,
  new RegExp(`^${MONTH}[\\s-]?(?:19|20)?\\d{2}$`, 'i'),
]

const isTimeAxis = (table: ChartTable) =>
  table.rows.length >= 2 && table.rows.every((row) => TIME_LABELS.some((pattern) => pattern.test(row.label.trim())))

const isWhole = (values: number[]) =>
  values.every((value) => value >= 0) && Math.abs(values.reduce((sum, value) => sum + value, 0) - 100) <= 1

/**
 * Shape rule, first match wins. One series: a single row within 0-100 is a gauge, year or date labels a line, at most
 * 6 rows summing to 100 (within 1) a pie, else a bar. Several series: year or date labels a line, every row summing
 * to 100 a stacked bar, else a grouped bar.
 */
export function suggestChartType(table: ChartTable): ChartTypeName {
  const timeAxis = isTimeAxis(table)

  if (table.series.length > 1) {
    if (timeAxis) return 'line'
    return table.rows.length && table.rows.every((row) => isWhole(row.values)) ? 'barStacked' : 'barGrouped'
  }

  const values = table.rows.map((row) => row.values[0] ?? 0)

  if (values.length === 1 && values[0] >= 0 && values[0] <= 100) return 'gauge'
  if (timeAxis) return 'line'
  if (values.length >= 2 && values.length <= 6 && isWhole(values)) return 'pie'
  return 'bar'
}
