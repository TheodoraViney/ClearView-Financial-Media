import { createContext } from 'react'

import type { ChartIssue, ChartTypeName } from '@/lib/charts/types'

export type BuildStatus =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'done'; message: string; notes: string[] }
  | { kind: 'error'; message: string; errors: ChartIssue[] }

/**
 * What the chart's data field can do beyond its own value: the chart input owns the writes to the other fields (the
 * chart type, and the fields "Build the table from this text" fills), and hands them to the data field through this.
 */
export type ChartActions = {
  chooseType: (type: ChartTypeName) => void
  buildFromText: () => void
  build: BuildStatus
}

export const ChartActionsContext = createContext<ChartActions | null>(null)
