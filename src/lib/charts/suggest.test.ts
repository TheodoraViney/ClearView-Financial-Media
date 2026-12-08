import { describe, expect, test } from 'bun:test'
import { checkChart } from './check'
import { CHART_TYPES } from './registry'
import { suggestChartType } from './suggest'
import { CHART_TYPE_NAMES, type ChartTable } from './types'

const table = (series: string[], rows: [string, ...number[]][]): ChartTable => ({
  series,
  rows: rows.map(([label, ...values]) => ({ label, values })),
})

describe('suggestChartType', () => {
  test.each([
    [
      'one series over years',
      table(
        ['AUM'],
        [
          ['2022', 1],
          ['2023', 2],
          ['2024', 3],
        ],
      ),
      'line',
    ],
    [
      'one series over quarters',
      table(
        ['AUM'],
        [
          ['Q1 2024', 1],
          ['Q2 2024', 2],
        ],
      ),
      'line',
    ],
    [
      'one series over months',
      table(
        ['AUM'],
        [
          ['Jan 2024', 1],
          ['Feb 2024', 2],
        ],
      ),
      'line',
    ],
    [
      'one series over fiscal years',
      table(
        ['AUM'],
        [
          ['FY2023', 1],
          ['FY 2024', 2],
          ['2024/25', 3],
        ],
      ),
      'line',
    ],
    [
      'one series over ISO dates',
      table(
        ['AUM'],
        [
          ['2024-01-31', 1],
          ['2024-02-29', 2],
        ],
      ),
      'line',
    ],
    [
      'shares summing to 100',
      table(
        ['Share'],
        [
          ['Yes', 60],
          ['No', 40],
        ],
      ),
      'pie',
    ],
    [
      'shares summing to 99.6',
      table(
        ['Share'],
        [
          ['A', 33.2],
          ['B', 33.2],
          ['C', 33.2],
        ],
      ),
      'pie',
    ],
    [
      'seven shares',
      table(
        ['Share'],
        [
          ['A', 10],
          ['B', 10],
          ['C', 10],
          ['D', 10],
          ['E', 10],
          ['F', 10],
          ['G', 40],
        ],
      ),
      'bar',
    ],
    [
      'shares with a negative',
      table(
        ['Share'],
        [
          ['A', 110],
          ['B', -10],
        ],
      ),
      'bar',
    ],
    [
      'one series',
      table(
        ['AUM'],
        [
          ['Zurich', 12],
          ['Geneva', 9],
        ],
      ),
      'bar',
    ],
    ['one value', table(['Share'], [['Use AI', 64]]), 'gauge'],
    ['one value above 100', table(['AUM'], [['Total', 640]]), 'bar'],
    ['no rows', table(['AUM'], []), 'bar'],
    [
      'several series over years',
      table(
        ['Asia', 'Europe'],
        [
          ['2023', 1, 2],
          ['2024', 3, 4],
        ],
      ),
      'line',
    ],
    [
      'several series summing to 100 per row',
      table(
        ['Up', 'Down'],
        [
          ['Cash', 40, 60],
          ['Bonds', 70, 30],
        ],
      ),
      'barStacked',
    ],
    [
      'several series',
      table(
        ['Asia', 'Europe'],
        [
          ['Cash', 1, 2],
          ['Bonds', 3, 4],
        ],
      ),
      'barGrouped',
    ],
  ] as const)('%s', (_, input, type) => {
    expect(suggestChartType(input)).toBe(type)
  })

  test.each([...CHART_TYPE_NAMES])('the suggestion for the %s example passes the check', (type) => {
    const { table: example, options } = CHART_TYPES[type].example
    const suggested = suggestChartType(example)

    expect(checkChart(suggested, example, options).ok).toBe(true)
  })
})
