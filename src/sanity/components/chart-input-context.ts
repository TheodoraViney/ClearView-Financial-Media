import { createContext } from 'react'

import type { ChartIssue, ChartTypeName } from '@/lib/charts/types'

export type BuildStatus =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'done'; message: string; notes: string[] }
  | { kind: 'error'; message: string; errors: ChartIssue[] }

export type ChartActions = {
  chooseType: (type: ChartTypeName) => void
  buildFromText: () => void
  build: BuildStatus
}

export const ChartActionsContext = createContext<ChartActions | null>(null)
