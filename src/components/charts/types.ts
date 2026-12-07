import type { ChartTypeName } from '@/lib/charts'

/** A `chart` block as it arrives from Sanity: every field may be missing until `checkChart` has passed it. */
export type ChartInput = {
  chartType?: string | null
  title?: string | null
  takeaway?: string | null
  source?: string | null
  prefix?: string | null
  suffix?: string | null
  max?: number | null
  series?: (string | null)[] | null
  rows?: ({ label?: string | null; values?: (number | null)[] | null } | null)[] | null
}

export type NivoChartType = Exclude<ChartTypeName, 'gauge'>

export type ChartFormat = { prefix: string | null; suffix: string | null }
