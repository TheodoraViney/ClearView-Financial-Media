import type { BarDatum, BarSvgProps } from '@nivo/bar'

import { CHART_INK, CHART_MUTED, CHART_RULE } from '../palette'
import { FONT_SIZE } from './measure'

export type NivoTheme = NonNullable<BarSvgProps<BarDatum>['theme']>

/** The family the PDF registers; the web passes `var(--font-sans)` so the page's own Onest face is used. */
export const CHART_FONT_FAMILY = 'Onest, ui-sans-serif, system-ui, sans-serif'

export function chartTheme(fontFamily: string = CHART_FONT_FAMILY): NivoTheme {
  const text = { fontFamily, fontSize: FONT_SIZE, fill: CHART_MUTED }

  return {
    background: 'transparent',
    text,
    axis: {
      domain: { line: { stroke: CHART_RULE, strokeWidth: 0 } },
      ticks: { line: { stroke: CHART_RULE, strokeWidth: 0 }, text },
      legend: { text: { ...text, fill: CHART_INK } },
    },
    grid: { line: { stroke: CHART_RULE, strokeWidth: 1 } },
    labels: { text: { fontFamily, fontSize: FONT_SIZE, fontWeight: 500, fill: CHART_INK } },
    tooltip: {
      container: {
        background: '#ffffff',
        color: CHART_INK,
        fontFamily,
        fontSize: 13,
        borderRadius: 4,
        border: `1px solid ${CHART_RULE}`,
        boxShadow: '0 4px 16px rgb(31 43 50 / 0.08)',
        padding: '6px 10px',
      },
    },
  }
}
