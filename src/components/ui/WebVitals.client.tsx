'use client'

import { useReportWebVitals } from 'next/web-vitals'

import { track, type WebVitalName, type WebVitalRating } from '@/lib/analytics'

type ReportWebVitalsCallback = Parameters<typeof useReportWebVitals>[0]

const REPORTED: readonly string[] = ['LCP', 'CLS', 'INP', 'FCP', 'TTFB'] satisfies WebVitalName[]

// CLS is a unitless score around 0.1; GA4 metrics want whole numbers, so it is sent ×1000. The others are milliseconds.
const toInteger = (name: string, value: number) => Math.round(name === 'CLS' ? value * 1000 : value)

// At module level: a new function reference would make Next report the metrics seen so far again.
const report: ReportWebVitalsCallback = ({ name, value, delta, rating, id, navigationType }) => {
  if (!REPORTED.includes(name)) {
    return
  }

  track('web_vitals', {
    metric_name: name as WebVitalName,
    metric_value: toInteger(name, value),
    metric_rating: rating as WebVitalRating,
    metric_id: id,
    metric_delta: toInteger(name, delta),
    navigation_type: navigationType,
  })
}

/**
 * Field Core Web Vitals as `web_vitals` events, once in the brand layout outside draft mode. Renders nothing.
 * Client-side navigations report their own set with `navigation_type: 'soft-navigation'`. In `next dev` every metric
 * arrives twice: Strict Mode runs Next's effect twice and the observers cannot be removed. Production sends one.
 */
export function WebVitals() {
  useReportWebVitals(report)

  return null
}
