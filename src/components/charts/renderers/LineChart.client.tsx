'use client'

import { Line, type SliceTooltipProps } from '@nivo/line'

import { lineProps, type LineSeries } from '../nivo/props'
import type { ChartRendererProps } from '../renderers'
import { WEB_FONT_FAMILY } from './font'

function SliceTooltip({ slice }: SliceTooltipProps<LineSeries>) {
  return (
    <div className="grid gap-1 rounded-sm bg-white px-2.5 py-1.5 text-caption text-foreground shadow-hint inset-ring inset-ring-border">
      <span className="font-medium">{slice.points[0]?.data.x}</span>
      {slice.points.map((point) => (
        <span key={point.id} className="flex items-center gap-2 whitespace-nowrap">
          <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: point.seriesColor }} />
          {point.seriesId}: <span className="tabular-nums">{point.data.yFormatted}</span>
        </span>
      ))}
    </div>
  )
}

export function LineChart({ table, format, width, height, animate }: ChartRendererProps) {
  const props = lineProps(table, { ...format, width, height, fontFamily: WEB_FONT_FAMILY })

  return (
    <Line
      {...props}
      width={width}
      height={height}
      animate={animate}
      isInteractive
      enableSlices="x"
      enableCrosshair
      crosshairType="x"
      sliceTooltip={SliceTooltip}
    />
  )
}
