import { expect, test } from 'bun:test'
import { formatChartValue } from './format'

test.each([
  [1234567.891, {}, '1,234,567.89'],
  [12.5, { suffix: '%' }, '12.5%'],
  [12.1, { suffix: '%' }, '12.1%'],
  [12.0, { suffix: '%' }, '12%'],
  [3.456, { prefix: 'US$', suffix: 'bn' }, 'US$3.46bn'],
  [-1200, { prefix: '£' }, '-£1,200'],
  [-0.001, { prefix: '£' }, '£0'],
  [0, { prefix: null, suffix: null }, '0'],
  [1.005, undefined, '1.01'],
] as const)('%p with %p reads %p', (value, options, text) => {
  expect(formatChartValue(value, options)).toBe(text)
})
