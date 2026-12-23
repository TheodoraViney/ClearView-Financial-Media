'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import type { ChartTable } from '@/lib/charts'

import { chartHeight } from './nivo/props'
import { CHART_RENDERERS } from './renderers'
import type { ChartFormat, NivoChartType } from './types'

const WIDTH_BEFORE_MEASURED = 640

const MOTION_QUERIES = ['(prefers-reduced-motion: reduce)', 'print']

function subscribeMotion(onChange: () => void) {
  const lists = MOTION_QUERIES.map((query) => window.matchMedia(query))

  lists.forEach((list) => list.addEventListener('change', onChange))

  return () => lists.forEach((list) => list.removeEventListener('change', onChange))
}

const motionAllowed = () => MOTION_QUERIES.every((query) => !window.matchMedia(query).matches)

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number | null>(null)

  useEffect(() => {
    const element = ref.current

    if (!element) return

    const observer = new ResizeObserver(([entry]) => {
      const measured = Math.floor(entry?.contentRect.width ?? 0)

      if (measured > 0) setWidth(measured)
    })

    observer.observe(element)

    return () => observer.disconnect()
  }, [])

  return { ref, width }
}

export function ChartCanvas({ type, table, format }: { type: NivoChartType; table: ChartTable; format: ChartFormat }) {
  const { ref, width } = useWidth()
  const animate = useSyncExternalStore(subscribeMotion, motionAllowed, () => false)
  const height = chartHeight(type, table, width ?? WIDTH_BEFORE_MEASURED, format)
  const Renderer = CHART_RENDERERS[type]

  return (
    <div ref={ref} className="w-full min-w-0" style={{ height }}>
      {width && <Renderer type={type} table={table} format={format} width={width} height={height} animate={animate} />}
    </div>
  )
}
