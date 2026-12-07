import { GAUGE_DEFAULT_MAX, formatChartValue, type ChartTable } from '@/lib/charts'
import type { ResearchGauge } from '@/components/ui/ResearchChartGauges.client'

import type { ChartFormat } from './types'

/** A checked gauge table as ResearchChartGauges props: one gauge per row, the last row in accent. */
export function gaugeProps(table: ChartTable, format: ChartFormat, max: number | null): ResearchGauge[] {
  const scale = max ?? GAUGE_DEFAULT_MAX
  const outOf = max !== null && !format.suffix ? ` / ${formatChartValue(max, { prefix: format.prefix })}` : ''

  return table.rows.map(({ label, values: [value] }, index) => {
    const percent = Math.min(100, Math.max(0, (value / scale) * 100))
    const figure = `${formatChartValue(value, format)}${outOf}`

    return {
      key: label,
      label,
      value: figure,
      percent,
      current: index === table.rows.length - 1,
      ariaLabel: `${label}: ${figure} (${Math.round(percent)}% of scale)`,
    }
  })
}
