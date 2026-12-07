import dynamic from 'next/dynamic'
import type { ComponentType } from 'react'

import type { ChartTable } from '@/lib/charts'

import type { ChartFormat, NivoChartType } from './types'

export type ChartRendererProps = {
  type: NivoChartType
  table: ChartTable
  format: ChartFormat
  width: number
  height: number
  animate: boolean
}

const bars = dynamic(() => import('./renderers/BarChart.client').then((module) => module.BarChart), { ssr: false })

// Kept apart from Chart and the core, so a module that only checks or describes a chart never loads Nivo.
export const CHART_RENDERERS: Record<NivoChartType, ComponentType<ChartRendererProps>> = {
  bar: bars,
  barGrouped: bars,
  barStacked: bars,
  line: dynamic(() => import('./renderers/LineChart.client').then((module) => module.LineChart), { ssr: false }),
  pie: dynamic(() => import('./renderers/PieChart.client').then((module) => module.PieChart), { ssr: false }),
}
