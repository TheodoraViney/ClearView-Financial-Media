import type { z } from 'zod'
import type { ChartIssue } from './types'

export const issuePath = (path: readonly PropertyKey[]): string =>
  path.reduce<string>(
    (out, key) => (typeof key === 'number' ? `${out}[${key}]` : out ? `${out}.${String(key)}` : String(key)),
    '',
  )

export const toIssues = (error: z.ZodError): ChartIssue[] =>
  error.issues.map((issue) => ({ path: issuePath(issue.path), message: issue.message }))
