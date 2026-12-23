'use client'

import { Pie } from '@nivo/pie'

import { pieProps } from '../nivo/props'
import type { ChartRendererProps } from '../renderers'
import { WEB_FONT_FAMILY } from './font'

export function PieChart({ table, format, width, height, animate }: ChartRendererProps) {
  const props = pieProps(table, { ...format, width, height, fontFamily: WEB_FONT_FAMILY })

  return <Pie {...props} width={width} height={height} animate={animate} isInteractive />
}
