import { describe, expect, test } from 'bun:test'

import { reportChapters, reportFigures, splitAtGate } from './research-report-body'

const heading = (key: string, text: string, style = 'h2') => ({
  _key: key,
  _type: 'block',
  style,
  children: [{ text }],
})

const chart = (key: string, rows: { label: string; values: number[] }[]) => ({
  _key: key,
  _type: 'chart' as const,
  chartType: 'bar',
  series: ['Share'],
  rows,
})

const gate = (key: string) => ({ _key: key, _type: 'reportGate' })

describe('reportChapters', () => {
  test('takes h2 blocks only, prefixes and de-duplicates their ids', () => {
    const body = [
      heading('a', 'Key findings'),
      heading('b', 'Detail', 'h3'),
      heading('c', 'Key findings'),
      heading('d', '   '),
      heading('e', 'Outlook:'),
    ]

    expect(reportChapters(body)).toEqual([
      { key: 'a', id: 'chapter-key-findings', label: 'Key findings' },
      { key: 'c', id: 'chapter-key-findings-2', label: 'Key findings' },
      { key: 'e', id: 'chapter-outlook', label: 'Outlook' },
    ])
  })

  test('keeps document order when block keys look like numbers', () => {
    expect(reportChapters([heading('20', 'First'), heading('1', 'Second')]).map((chapter) => chapter.key)).toEqual([
      '20',
      '1',
    ])
  })
})

describe('reportFigures', () => {
  test('numbers the charts that pass their check, in document order', () => {
    const body = [
      chart('one', [
        { label: 'A', values: [1] },
        { label: 'B', values: [2] },
      ]),
      heading('h', 'Chapter'),
      chart('broken', [{ label: 'A', values: [1] }]),
      chart('two', [
        { label: 'C', values: [3] },
        { label: 'D', values: [4] },
      ]),
    ]

    expect(reportFigures(body)).toEqual({ one: 1, two: 2 })
  })
})

describe('splitAtGate', () => {
  const body = [heading('a', 'Open'), gate('g'), heading('b', 'Locked'), gate('g2')]

  test('locks everything after the first marker and drops the markers', () => {
    const { open, locked } = splitAtGate(body, true)

    expect(open.map((member) => member._key)).toEqual(['a'])
    expect(locked.map((member) => member._key)).toEqual(['b'])
  })

  test('locks the whole body without a marker', () => {
    const { open, locked } = splitAtGate([heading('a', 'Text')], true)

    expect(open).toEqual([])
    expect(locked.map((member) => member._key)).toEqual(['a'])
  })

  test('opens everything with the gate off', () => {
    const { open, locked } = splitAtGate(body, false)

    expect(open.map((member) => member._key)).toEqual(['a', 'b'])
    expect(locked).toEqual([])
  })
})
