import type { ReactNode } from 'react'

import { formatChartValue, type ChartTable } from '@/lib/charts'
import { cx } from '@/components/ui/cx'
import { Icon } from '@/components/ui/Icon'

import type { ChartLegendItem } from './nivo/props'
import type { ChartFormat } from './types'

/**
 * A report figure in the research-chart-card treatment (white, 1px `border` ring, radius 4, padding 16 / 24 from sm):
 * "Figure N" in accent over the title (16/20.8 500) as the figcaption, the takeaway (16/22.4 grey), the legend, the
 * chart, the source line (13 grey) and a "View data" disclosure under a rule. The disclosure holds the data as a table,
 * which is the chart's text alternative, so a drawn chart is hidden from assistive technology; the table stays in the
 * markup while closed. `legend="side"` puts the legend beside the chart once the figure is 512px wide (pie), else
 * the legend sits above the chart and wraps.
 */
export function ChartFrame({
  number,
  title,
  takeaway,
  source,
  legend,
  legendPlacement = 'above',
  legendShape = 'square',
  table,
  format,
  drawn = true,
  className,
  children,
}: {
  number?: number
  title?: ReactNode
  takeaway?: ReactNode
  source?: ReactNode
  legend?: ChartLegendItem[] | null
  legendPlacement?: 'above' | 'side'
  legendShape?: 'square' | 'line'
  table: ChartTable
  format: ChartFormat
  /** False when the chart carries its own accessible names, as the gauges do. */
  drawn?: boolean
  className?: string
  children: ReactNode
}) {
  const side = legendPlacement === 'side'
  const legendList = legend && <ChartLegend items={legend} shape={legendShape} vertical={side} />

  return (
    <figure
      className={cx(
        '@container m-0 grid min-w-0 gap-4 rounded-sm bg-white p-4 inset-ring inset-ring-border sm:p-6',
        className,
      )}
    >
      {(number !== undefined || title) && (
        <figcaption className="grid min-w-0 gap-1">
          {number !== undefined && <span className="text-caption font-medium text-accent">Figure {number}</span>}
          {title && <span className="text-base leading-title font-medium text-pretty text-foreground">{title}</span>}
        </figcaption>
      )}
      {takeaway && <p className="-mt-2 min-w-0 text-base leading-copy text-pretty text-grey">{takeaway}</p>}
      <div
        className={cx(
          'grid min-w-0 gap-3',
          side && '@lg:grid-cols-[minmax(0,17.5rem)_minmax(0,1fr)] @lg:items-center @lg:gap-8',
        )}
      >
        {!side && legendList}
        <div aria-hidden={drawn || undefined} className="min-w-0">
          {children}
        </div>
        {side && legendList}
      </div>
      {source && <p className="min-w-0 text-caption text-pretty text-grey">Source: {source}</p>}
      <details className="group min-w-0 border-t border-border pt-3">
        <summary className="flex cursor-pointer details-marker-none items-center gap-2 text-caption font-medium text-foreground">
          View data
          <Icon
            name="disclosure-chevron"
            className="text-grey transition-transform duration-180 ease-out group-open:rotate-180"
          />
        </summary>
        <ChartDataTable title={title} table={table} format={format} />
      </details>
    </figure>
  )
}

function ChartLegend({
  items,
  shape,
  vertical,
}: {
  items: ChartLegendItem[]
  shape: 'square' | 'line'
  vertical: boolean
}) {
  return (
    <ul
      aria-hidden="true"
      className={cx(
        'm-0 min-w-0 list-none p-0 text-caption text-grey',
        vertical ? 'grid max-w-sm gap-2' : 'flex flex-wrap gap-x-4 gap-y-1.5',
      )}
    >
      {items.map((item) => (
        <li key={item.key} className="flex min-w-0 items-baseline gap-2">
          <span
            className={cx(
              'shrink-0 self-center',
              shape === 'line' ? 'h-0.5 w-4 rounded-full' : 'size-2.5 rounded-[2px]',
            )}
            style={{ backgroundColor: item.color }}
          />
          <span className="min-w-0 text-pretty">{item.label}</span>
          {item.value && (
            <span className="ml-auto pl-3 font-medium whitespace-nowrap text-foreground tabular-nums">{item.value}</span>
          )}
        </li>
      ))}
    </ul>
  )
}

function ChartDataTable({ title, table, format }: { title?: ReactNode; table: ChartTable; format: ChartFormat }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full border-collapse text-left text-caption">
        <caption className="sr-only">{title || 'Chart data'}</caption>
        <thead>
          <tr className="border-b border-border">
            <td className="py-2 pr-4" />
            {table.series.map((series) => (
              <th
                key={series}
                scope="col"
                className="py-2 pl-4 text-right align-bottom font-medium text-pretty text-foreground"
              >
                {series}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.label} className="border-b border-border last:border-b-0">
              <th scope="row" className="py-2 pr-4 font-normal text-pretty text-grey">
                {row.label}
              </th>
              {row.values.map((value, index) => (
                <td key={table.series[index]} className="py-2 pl-4 text-right whitespace-nowrap text-foreground tabular-nums">
                  {formatChartValue(value, format)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
