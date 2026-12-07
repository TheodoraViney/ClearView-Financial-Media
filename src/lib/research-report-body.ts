import { stegaClean } from '@sanity/client/stega'

import { checkChart } from './charts'
import { headingAnchors } from './heading-anchors'

/*
 * The structure of a research report body (`reportBody`), shared by the report page and its PDF. Pure: no React, no
 * Sanity client.
 */

/** A chapter: an h2 of the body, with its anchor id and its plain heading text. */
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

/**
 * The body's chapters in order. Ids are `chapter-` plus the slug of the cleaned heading text, made unique with -2, -3,
 * so a chapter called "Key findings" never takes the landing section's id. An h2 without text is no chapter.
 */
export function reportChapters(body: readonly BodyMember[]): ReportChapter[] {
  const headings = body.filter((member) => member._type === 'block' && stegaClean(member.style) === 'h2')
  const { ids, items } = headingAnchors(headings)
  const labels = new Map(items.map((item) => [item.id, item.label]))

  return headings.flatMap((heading) => {
    const id = ids[heading._key]

    return id ? [{ key: heading._key, id: `chapter-${id}`, label: labels.get(id) ?? '' }] : []
  })
}

/** Whether a chart block passes `checkChart`, the test the web and PDF renderers draw it by. */
export function isDrawableChart(chart: ChartMember): boolean {
  const table = {
    series: chart.series?.map((series) => stegaClean(series)),
    rows: chart.rows?.map((row) => row && { label: stegaClean(row.label), values: row.values }),
  }

  return checkChart(stegaClean(chart.chartType), table, { max: chart.max ?? null }).ok
}

/** Figure numbers by block key: the charts that pass their check, 1, 2, 3 in document order. */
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

/**
 * The body split at the gate: `open` before the first `reportGate` block, `locked` after it, every gate marker left
 * out. With no marker the whole body is locked. With the gate off everything is open.
 */
export function splitAtGate<T extends { _type: string }>(
  body: readonly T[],
  gateEnabled: boolean,
): { open: T[]; locked: T[] } {
  const marker = body.findIndex((member) => member._type === 'reportGate')
  const content = (members: readonly T[]) => members.filter((member) => member._type !== 'reportGate')

  if (!gateEnabled) {
    return { open: content(body), locked: [] }
  }

  return marker < 0
    ? { open: [], locked: content(body) }
    : { open: content(body.slice(0, marker)), locked: content(body.slice(marker + 1)) }
}
