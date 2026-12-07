const NUMBER = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 })

export type ChartValueFormat = { prefix?: string | null; suffix?: string | null }

/** `-£1,234.5`: en-GB grouping, at most 2 decimals, the sign before the prefix. */
export function formatChartValue(value: number, { prefix, suffix }: ChartValueFormat = {}): string {
  const digits = NUMBER.format(Math.abs(value))
  const sign = value < 0 && digits !== '0' ? '-' : ''

  return `${sign}${prefix ?? ''}${digits}${suffix ?? ''}`
}
