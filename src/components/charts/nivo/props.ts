import type { BarDatum, BarLayer, BarSvgProps } from '@nivo/bar'
import type { LineSvgProps } from '@nivo/line'
import type { PieSvgProps } from '@nivo/pie'

import { formatChartValue, type ChartTable } from '@/lib/charts'

import { CHART_INK, CHART_MUTED, CHART_PALETTE, chartColor, textColorOn } from '../palette'
import type { ChartFormat, NivoChartType } from '../types'
import { FONT_SIZE, LINE_HEIGHT, niceTicks, textWidth, wrapText } from './measure'
import { TICK_PADDING, VALUE_LABEL_GAP, barValueLabels, wrappedTick } from './svg'
import { CHART_FONT_FAMILY, chartTheme } from './theme'

export type ChartBuildInput = {
  /** The drawing size. The builders lay the chart out for it; the caller still passes both to the Nivo component. */
  width: number
  height: number
  prefix?: string | null
  suffix?: string | null
  palette?: readonly string[]
  fontFamily?: string
}

type Drawn = 'width' | 'height' | 'animate' | 'motionConfig'

export type NivoBarProps = Omit<BarSvgProps<BarDatum>, Drawn>
export type LineSeries = { id: string; data: { x: string; y: number }[] }
export type NivoLineProps = Omit<LineSvgProps<LineSeries>, Drawn>
export type PieSlice = { id: string; label: string; value: number; color: string }
export type NivoPieProps = Omit<PieSvgProps<PieSlice>, Drawn>

const NARROW_WIDTH = 480
const EDGE = 8
const MAX_LABEL_LINES = 2

const seriesKey = (index: number) => `s${index}`

const formatOf = ({ prefix, suffix }: ChartBuildInput): ChartFormat => ({ prefix: prefix ?? null, suffix: suffix ?? null })

const widest = (texts: string[]) => Math.max(0, ...texts.map((text) => textWidth(text)))

const zeroLine = (axis: 'x' | 'y') => ({ axis, value: 0, lineStyle: { stroke: CHART_INK, strokeWidth: 1 } })

/** Moves a scale end out so a label `room` px long fits between the extreme value and the end of a `size` px plot. */
function makeRoom(ticks: number[], extreme: number, size: number, room: number): [number, number] {
  const low = ticks[0]
  const high = ticks[ticks.length - 1]
  const spare = ((extreme - low) / (high - low)) * size

  if (extreme >= 0 || spare >= room || size <= room) return [low, high]

  return [low - ((room - spare) * (high - low)) / (size - room), high]
}

type BarMode = 'bar' | 'barGrouped' | 'barStacked'

type BarLayout = {
  horizontal: boolean
  height: number
  margin: { top: number; right: number; bottom: number; left: number }
  padding: number
  innerPadding: number
  labels: Map<string, string[]>
  ticks: number[]
  /** Values outside the bar ends (bar, grouped), or inside the segments (stacked). */
  valueLabels: boolean
  labelSkip: number
}

function barExtent(table: ChartTable, mode: BarMode): [number, number] {
  const sums =
    mode === 'barStacked'
      ? table.rows.flatMap(({ values }) => [
          values.reduce((sum, value) => sum + Math.max(value, 0), 0),
          values.reduce((sum, value) => sum + Math.min(value, 0), 0),
        ])
      : table.rows.flatMap(({ values }) => values)

  return [Math.min(0, ...sums), Math.max(0, ...sums)]
}

function verticalBarLayout(table: ChartTable, mode: BarMode, width: number, format: ChartFormat): BarLayout | null {
  const [min, max] = barExtent(table, mode)
  const ticks = niceTicks(min, max, 5)
  const left = widest(ticks.map((tick) => formatChartValue(tick, format))) + TICK_PADDING + 2
  const plot = width - left - EDGE
  const count = table.rows.length
  const perGroup = mode === 'barGrouped' ? table.series.length : 1
  const innerPadding = mode === 'barGrouped' ? 2 : 0
  const widestBand = perGroup * (mode === 'barGrouped' ? 44 : 64) + innerPadding * (perGroup - 1)
  // Nivo pads the band scale inside and out by the same share, so a step is plot / (count + padding).
  const padding = Math.max(mode === 'barGrouped' ? 0.24 : 0.32, (plot - widestBand * count) / (plot + widestBand))
  const step = plot / (count + padding)
  const barWidth = (step * (1 - padding) - innerPadding * (perGroup - 1)) / perGroup
  const wrapped = table.rows.map(({ label }) => [label, wrapText(label, step - 12, MAX_LABEL_LINES)] as const)

  if (barWidth < 8 || wrapped.some(([, { cut }]) => cut)) return null

  const values = table.rows.flatMap(({ values }) => values.map((value) => formatChartValue(value, format)))
  const room = mode === 'bar' ? step - 6 : mode === 'barGrouped' ? barWidth + innerPadding : barWidth - 4
  const lines = Math.max(...wrapped.map(([, { lines }]) => lines.length))

  return {
    horizontal: false,
    height: (width < NARROW_WIDTH ? 260 : 320) + (lines - 1) * LINE_HEIGHT,
    margin: {
      top: mode === 'barStacked' ? 12 : 24,
      right: EDGE,
      bottom: TICK_PADDING + lines * LINE_HEIGHT + 4,
      left,
    },
    padding,
    innerPadding,
    labels: new Map(wrapped.map(([label, { lines }]) => [label, lines])),
    ticks,
    valueLabels: widest(values) <= room,
    labelSkip: LINE_HEIGHT + 2,
  }
}

function horizontalBarLayout(table: ChartTable, mode: BarMode, width: number, format: ChartFormat): BarLayout {
  const [min, max] = barExtent(table, mode)
  const column = Math.max(72, Math.min(width * 0.4, 220))
  const wrapped = table.rows.map(({ label }) => [label, wrapText(label, column - TICK_PADDING, MAX_LABEL_LINES)] as const)
  const left = widest(wrapped.flatMap(([, { lines }]) => lines)) + TICK_PADDING + 2
  const values = table.rows.flatMap(({ values }) => values.map((value) => formatChartValue(value, format)))
  const outside = mode !== 'barStacked' && widest(values) + VALUE_LABEL_GAP + 4 <= width * 0.25
  const labelRoom = outside ? widest(values) + VALUE_LABEL_GAP + 4 : EDGE

  let ticks = niceTicks(min, max, 5)

  for (let count = 5; count > 1; count--) {
    ticks = niceTicks(min, max, count)
    const tickWidth = widest(ticks.map((tick) => formatChartValue(tick, format)))

    if (ticks.length * (tickWidth + 16) <= width - left - labelRoom) break
  }

  const lastTick = textWidth(formatChartValue(ticks[ticks.length - 1], format))
  const perGroup = mode === 'barGrouped' ? table.series.length : 1
  const thickness = mode === 'barGrouped' ? 12 : 20
  const innerPadding = mode === 'barGrouped' ? 2 : 0
  const lines = Math.max(...wrapped.map(([, { lines }]) => lines.length))
  const band = perGroup * thickness + (perGroup - 1) * innerPadding
  const step = Math.max(band + (mode === 'barGrouped' ? 14 : 12), lines * LINE_HEIGHT + 10)
  const padding = 1 - band / step
  const margin = {
    top: 4,
    right: Math.max(labelRoom, lastTick / 2 + 2),
    bottom: TICK_PADDING + LINE_HEIGHT + 4,
    left,
  }

  return {
    horizontal: true,
    height: Math.round(margin.top + margin.bottom + step * (table.rows.length + padding)),
    margin,
    padding,
    innerPadding,
    labels: new Map(wrapped.map(([label, { lines }]) => [label, lines])),
    ticks,
    valueLabels: mode === 'barStacked' || outside,
    labelSkip: widest(values) + 6,
  }
}

function barLayout(table: ChartTable, mode: BarMode, width: number, format: ChartFormat): BarLayout {
  return verticalBarLayout(table, mode, width, format) ?? horizontalBarLayout(table, mode, width, format)
}

function buildBarProps(table: ChartTable, mode: BarMode, input: ChartBuildInput): NivoBarProps {
  const format = formatOf(input)
  const palette = input.palette ?? CHART_PALETTE
  const fontFamily = input.fontFamily ?? CHART_FONT_FAMILY
  const layout = barLayout(table, mode, input.width, format)
  const { horizontal, margin, ticks, labels } = layout
  const keys = table.series.map((_, index) => seriesKey(index))
  const data = table.rows.map(({ label, values }) =>
    Object.fromEntries([['label', label], ...values.map((value, index) => [keys[index], value])]),
  )
  const plot = horizontal ? input.width - margin.left - margin.right : input.height - margin.top - margin.bottom
  const outside = layout.valueLabels && mode !== 'barStacked'
  const values = table.rows.flatMap((row) => row.values)
  const extreme = Math.min(0, ...values)
  const negativeRoom = horizontal
    ? widest(values.filter((value) => value < 0).map((value) => formatChartValue(value, format))) + VALUE_LABEL_GAP + 2
    : LINE_HEIGHT + VALUE_LABEL_GAP
  const [low, high] = outside ? makeRoom(ticks, extreme, plot, negativeRoom) : [ticks[0], ticks[ticks.length - 1]]
  const formatValue = (value: number) => formatChartValue(value, format)
  const valueAxis = { tickValues: ticks, tickSize: 0, tickPadding: TICK_PADDING, format: formatValue }
  const categoryAxis = { tickSize: 0, tickPadding: 0, renderTick: wrappedTick(labels, horizontal ? 'left' : 'bottom', { fontFamily, fill: CHART_MUTED }) }
  const layers: BarLayer<BarDatum>[] = ['grid', 'axes', 'bars', 'markers']

  if (outside) layers.push(barValueLabels(horizontal, format, { fontFamily }))

  return {
    data: horizontal ? data.toReversed() : data,
    keys,
    indexBy: 'label',
    groupMode: mode === 'barGrouped' ? 'grouped' : 'stacked',
    layout: horizontal ? 'horizontal' : 'vertical',
    margin,
    padding: layout.padding,
    innerPadding: layout.innerPadding,
    valueScale: { type: 'linear', min: low, max: high, nice: false, clamp: false },
    indexScale: { type: 'band', round: false },
    colors: mode === 'bar' ? () => chartColor(0, palette) : ({ id }) => chartColor(keys.indexOf(String(id)), palette),
    borderWidth: 0,
    borderRadius: 0,
    enableGridX: horizontal,
    enableGridY: !horizontal,
    gridXValues: horizontal ? ticks : undefined,
    gridYValues: horizontal ? undefined : ticks,
    axisTop: null,
    axisRight: null,
    axisBottom: horizontal ? valueAxis : categoryAxis,
    axisLeft: horizontal ? categoryAxis : valueAxis,
    enableLabel: mode === 'barStacked' && layout.valueLabels,
    label: ({ value }) => (value === null ? '' : formatValue(value)),
    labelPosition: 'middle',
    labelSkipWidth: horizontal ? layout.labelSkip : 0,
    labelSkipHeight: horizontal ? 0 : layout.labelSkip,
    labelTextColor: ({ color }) => textColorOn(color),
    enableTotals: false,
    valueFormat: formatValue,
    tooltipLabel: ({ id, indexValue }) =>
      mode === 'bar' ? String(indexValue) : `${table.series[keys.indexOf(String(id))]}, ${indexValue}`,
    markers: [zeroLine(horizontal ? 'x' : 'y')],
    legends: [],
    layers,
    theme: chartTheme(fontFamily),
    role: 'img',
    isInteractive: false,
    isFocusable: false,
  }
}

export const barProps = (table: ChartTable, input: ChartBuildInput) => buildBarProps(table, 'bar', input)
export const barGroupedProps = (table: ChartTable, input: ChartBuildInput) => buildBarProps(table, 'barGrouped', input)
export const barStackedProps = (table: ChartTable, input: ChartBuildInput) => buildBarProps(table, 'barStacked', input)

type LineLayout = {
  height: number
  margin: { top: number; right: number; bottom: number; left: number }
  ticks: number[]
  shown: string[]
  labels: Map<string, string[]>
}

function lineLayout(table: ChartTable, width: number, format: ChartFormat, height?: number): LineLayout {
  const values = table.rows.flatMap(({ values }) => values)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const low = min >= 0 && min <= max / 2 ? 0 : min
  const high = max <= 0 && max >= min / 2 ? 0 : max
  const baseHeight = width < NARROW_WIDTH ? 240 : 300
  const ticks = niceTicks(low, high, Math.max(3, Math.round((height ?? baseHeight) / 60)))
  const left = Math.max(widest(ticks.map((tick) => formatChartValue(tick, format))) + TICK_PADDING + 2, 24)
  const count = table.rows.length
  const single = table.rows.map(({ label }) => Math.min(textWidth(label), 140))
  const spacing = (width - left - 16) / Math.max(count - 1, 1)
  const every = Math.max(1, Math.ceil((Math.max(...single) + 12) / spacing))
  const shown = table.rows.filter((_, index) => index % every === 0).map(({ label }) => label)
  const room = Math.max(spacing * every - 10, 40)
  const labels = new Map(shown.map((label) => [label, wrapText(label, room, MAX_LABEL_LINES).lines]))
  const lines = Math.max(...[...labels.values()].map((each) => each.length))
  const edge = (label: string | undefined) => widest(labels.get(label ?? '') ?? []) / 2 + 2
  const lastShown = shown[shown.length - 1] === table.rows[count - 1].label ? shown[shown.length - 1] : undefined

  return {
    height: baseHeight + (lines - 1) * LINE_HEIGHT,
    margin: {
      top: 12,
      right: Math.max(16, edge(lastShown)),
      bottom: TICK_PADDING + lines * LINE_HEIGHT + 4,
      left: Math.max(left, edge(shown[0])),
    },
    ticks,
    shown,
    labels,
  }
}

export function lineProps(table: ChartTable, input: ChartBuildInput): NivoLineProps {
  const format = formatOf(input)
  const palette = input.palette ?? CHART_PALETTE
  const fontFamily = input.fontFamily ?? CHART_FONT_FAMILY
  const { margin, ticks, shown, labels } = lineLayout(table, input.width, format, input.height)
  const formatValue = (value: number) => formatChartValue(value, format)
  const low = ticks[0]
  const high = ticks[ticks.length - 1]

  return {
    data: table.series.map((name, index) => ({
      id: name,
      data: table.rows.map(({ label, values }) => ({ x: label, y: values[index] })),
    })),
    margin,
    xScale: { type: 'point' },
    yScale: { type: 'linear', min: low, max: high, stacked: false, nice: false },
    yFormat: (value) => formatValue(Number(value)),
    curve: 'linear',
    colors: ({ id }) => chartColor(table.series.indexOf(String(id)), palette),
    lineWidth: 2.5,
    enablePoints: table.rows.length <= 24,
    pointSize: 7,
    pointColor: '#ffffff',
    pointBorderWidth: 2,
    pointBorderColor: { from: 'seriesColor' },
    enableArea: false,
    enableGridX: false,
    enableGridY: true,
    gridYValues: ticks,
    axisTop: null,
    axisRight: null,
    axisLeft: { tickValues: ticks, tickSize: 0, tickPadding: TICK_PADDING, format: formatValue },
    axisBottom: {
      tickValues: shown,
      tickSize: 0,
      tickPadding: 0,
      renderTick: wrappedTick(labels, 'bottom', { fontFamily, fill: CHART_MUTED }),
    },
    markers: low < 0 && high > 0 ? [zeroLine('y')] : [],
    legends: [],
    layers: ['grid', 'markers', 'axes', 'lines', 'crosshair', 'points', 'slices', 'mesh'],
    theme: chartTheme(fontFamily),
    role: 'img',
    isInteractive: false,
  }
}

const PIE_INNER_RADIUS = 0.58

export function pieProps(table: ChartTable, input: ChartBuildInput): NivoPieProps {
  const format = formatOf(input)
  const palette = input.palette ?? CHART_PALETTE
  const fontFamily = input.fontFamily ?? CHART_FONT_FAMILY
  const formatValue = (value: number) => formatChartValue(value, format)
  const data = table.rows.map(({ label, values }, index) => ({
    id: label,
    label,
    value: values[0],
    color: chartColor(index, palette),
  }))
  const radius = Math.min(input.width, input.height) / 2 - 4
  const ring = radius * (1 - PIE_INNER_RADIUS)
  const middle = radius * (1 + PIE_INNER_RADIUS) / 2
  const labelWidth = widest(data.map(({ value }) => formatValue(value)))
  const labelsFit = ring >= FONT_SIZE + 8 && labelWidth <= ring * 1.15

  return {
    data,
    margin: { top: 4, right: 4, bottom: 4, left: 4 },
    innerRadius: PIE_INNER_RADIUS,
    padAngle: 0.8,
    cornerRadius: 0,
    sortByValue: false,
    startAngle: 0,
    activeOuterRadiusOffset: 4,
    colors: ({ data: slice }) => slice.color,
    borderWidth: 0,
    valueFormat: formatValue,
    enableArcLabels: labelsFit,
    arcLabel: ({ value }) => formatValue(value),
    arcLabelsRadiusOffset: 0.5,
    arcLabelsSkipAngle: ((labelWidth + 10) / middle) * (180 / Math.PI),
    arcLabelsTextColor: ({ data: slice }) => textColorOn(slice.color),
    enableArcLinkLabels: false,
    legends: [],
    layers: ['arcs', 'arcLabels'],
    theme: chartTheme(fontFamily),
    role: 'img',
    isInteractive: false,
  }
}

export const NIVO_PROPS = {
  bar: barProps,
  barGrouped: barGroupedProps,
  barStacked: barStackedProps,
  line: lineProps,
  pie: pieProps,
} as const

/** The height a chart is drawn at for `width`: bars grow with their rows, a pie stays about square. */
export function chartHeight(type: NivoChartType, table: ChartTable, width: number, format: Partial<ChartFormat> = {}) {
  const formatted = { prefix: format.prefix ?? null, suffix: format.suffix ?? null }

  if (type === 'line') return lineLayout(table, width, formatted).height
  if (type === 'pie') return Math.round(Math.max(180, Math.min(width, 280)))

  return barLayout(table, type, width, formatted).height
}

export type ChartLegendItem = { key: string; label: string; color: string; value?: string }

/** The HTML legend's items, or null where the chart needs none (one series, read from the title). */
export function chartLegend(
  type: NivoChartType,
  table: ChartTable,
  format: Partial<ChartFormat> = {},
  palette: readonly string[] = CHART_PALETTE,
): ChartLegendItem[] | null {
  if (type === 'pie')
    return table.rows.map(({ label, values }, index) => ({
      key: label,
      label,
      color: chartColor(index, palette),
      value: formatChartValue(values[0], format),
    }))
  if (type === 'bar' || table.series.length < 2) return null

  return table.series.map((label, index) => ({ key: label, label, color: chartColor(index, palette) }))
}
