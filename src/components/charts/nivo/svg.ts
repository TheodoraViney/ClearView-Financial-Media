import type { BarCustomLayerProps, BarDatum } from '@nivo/bar'
import { createElement } from 'react'

import { formatChartValue } from '@/lib/charts'

import { CHART_INK } from '../palette'
import type { ChartFormat } from '../types'
import { FONT_SIZE, LINE_HEIGHT } from './measure'

export const TICK_PADDING = 8
export const VALUE_LABEL_GAP = 5

// Baseline offsets as numbers rather than `dominant-baseline`, which the SVG-to-PDF mapping does not carry.
const CAP_HEIGHT = FONT_SIZE * 0.72
const MIDDLE = FONT_SIZE * 0.35

type TextStyle = { fontFamily: string; fill?: string; fontWeight?: number }

/** A category tick whose label was wrapped in advance: below a bottom axis (centred) or left of a left axis. */
export function wrappedTick(lines: ReadonlyMap<string, string[]>, side: 'bottom' | 'left', style: TextStyle) {
  return function WrappedTick({ value, x, y }: { value: string | number; x: number; y: number }) {
    const label = lines.get(String(value)) ?? [String(value)]
    const bottom = side === 'bottom'
    const firstY = bottom ? TICK_PADDING + 4 + CAP_HEIGHT : MIDDLE - ((label.length - 1) * LINE_HEIGHT) / 2

    return createElement(
      'g',
      { transform: `translate(${x},${y})` },
      createElement(
        'text',
        {
          textAnchor: bottom ? 'middle' : 'end',
          style: { fontFamily: style.fontFamily, fontSize: FONT_SIZE, fill: style.fill },
        },
        label.map((line, index) =>
          createElement('tspan', { key: index, x: bottom ? 0 : -TICK_PADDING, y: firstY + index * LINE_HEIGHT }, line),
        ),
      ),
    )
  }
}

/** Each bar's value just past its end: above or right of a positive bar, below or left of a negative one. */
export function barValueLabels(horizontal: boolean, format: ChartFormat, style: TextStyle) {
  return function BarValueLabels({ bars }: BarCustomLayerProps<BarDatum>) {
    return createElement(
      'g',
      null,
      bars.map((bar) => {
        const value = bar.data.value

        if (value === null) return null

        const negative = value < 0
        const position = horizontal
          ? {
              x: negative ? bar.x - VALUE_LABEL_GAP : bar.x + bar.width + VALUE_LABEL_GAP,
              y: bar.y + bar.height / 2 + MIDDLE,
              textAnchor: negative ? 'end' : 'start',
            }
          : {
              x: bar.x + bar.width / 2,
              y: negative ? bar.y + bar.height + VALUE_LABEL_GAP + CAP_HEIGHT : bar.y - VALUE_LABEL_GAP,
              textAnchor: 'middle',
            }

        return createElement(
          'text',
          {
            key: bar.key,
            ...position,
            style: {
              fontFamily: style.fontFamily,
              fontSize: FONT_SIZE,
              fontWeight: style.fontWeight ?? 500,
              fill: style.fill ?? CHART_INK,
              fontVariantNumeric: 'tabular-nums',
            },
          },
          formatChartValue(value, format),
        )
      }),
    )
  }
}
