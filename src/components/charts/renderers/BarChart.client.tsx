'use client'

import { Bar } from '@nivo/bar'

import { barGroupedProps, barProps, barStackedProps } from '../nivo/props'
import type { ChartRendererProps } from '../renderers'
import { WEB_FONT_FAMILY } from './font'

const BUILDERS = { bar: barProps, barGrouped: barGroupedProps, barStacked: barStackedProps }

export function BarChart({ type, table, format, width, height, animate }: ChartRendererProps) {
  const build = BUILDERS[type as keyof typeof BUILDERS]
  const props = build(table, { ...format, width, height, fontFamily: WEB_FONT_FAMILY })

  return <Bar {...props} width={width} height={height} animate={animate} isInteractive />
}
