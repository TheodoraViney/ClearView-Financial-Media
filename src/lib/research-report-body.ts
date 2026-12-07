import { stegaClean } from '@sanity/client/stega'

import { checkChart } from './charts'
import { headingAnchors } from './heading-anchors'

export type ReportChapter = { key: string; id: string; label: string }

type BodyMember = {
  _key: string
  _type: string
  style?: string | null
  children?: { text?: string | null }[] | null
}

type ChartMember = {
  _key: string
  _type: 'chart'
  chartType?: string | null
  max?: number | null
  series?: readonly (string | null)[] | null
  rows?: readonly ({ label?: string | null; values?: readonly (number | null)[] | null } | null)[] | null
}

const isChart = (member: { _type: string }): member is ChartMember => member._type === 'chart'

// The `chapter-` prefix keeps a chapter called "Key findings" off the landing section's id.
export function reportChapters(body: readonly BodyMember[]): ReportChapter[] {
  const headings = body.filter((member) => member._type === 'block' && stegaClean(member.style) === 'h2')
  const { ids, items } = headingAnchors(headings)
  const labels = new Map(items.map((item) => [item.id, item.label]))

  return headings.flatMap((heading) => {
    const id = ids[heading._key]

    return id ? [{ key: heading._key, id: `chapter-${id}`, label: labels.get(id) ?? '' }] : []
  })
}

export function isDrawableChart(chart: ChartMember): boolean {
  const table = {
    series: chart.series?.map((series) => stegaClean(series)),
    rows: chart.rows?.map((row) => row && { label: stegaClean(row.label), values: row.values }),
  }

  return checkChart(stegaClean(chart.chartType), table, { max: chart.max ?? null }).ok
}

export function reportFigures(body: readonly { _key: string; _type: string }[]): Record<string, number> {
  const figures: Record<string, number> = {}
  let count = 0

  for (const member of body) {
    if (isChart(member) && isDrawableChart(member)) {
      count += 1
      figures[member._key] = count
    }
  }

  return figures
}

export function splitAtGate<T extends { _type: string }>(
  body: readonly T[],
  gateEnabled: boolean,
): { open: T[]; locked: T[] } {
  const marker = body.findIndex((member) => member._type === 'reportGate')
  const withoutGateMarkers = (members: readonly T[]) => members.filter((member) => member._type !== 'reportGate')

  if (!gateEnabled) {
    return { open: withoutGateMarkers(body), locked: [] }
  }

  return marker < 0
    ? { open: [], locked: withoutGateMarkers(body) }
    : { open: withoutGateMarkers(body.slice(0, marker)), locked: withoutGateMarkers(body.slice(marker + 1)) }
}
