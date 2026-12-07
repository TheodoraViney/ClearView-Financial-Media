import { SparklesIcon } from '@sanity/icons/Sparkles'
import { Box, Button, Card, Flex, Spinner, Stack, Text, TextArea } from '@sanity/ui'
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { type FormPatch, type ObjectInputProps, set, setIfMissing, useClient } from 'sanity'

import { checkChart } from '@/lib/charts/check'
import { buildChartDataRequest, parseChartDataResponse } from '@/lib/charts/generation'
import { parseTable } from '@/lib/charts/tsv'
import { type ChartIssue, type ChartTable, isChartTypeName } from '@/lib/charts/types'

import {
  type StoredChart,
  type Suggestions,
  describeIssuePath,
  hasData,
  listFields,
  planDataWrite,
  sourceTextState,
  storedTable,
  storedTableText,
} from './chart-input-model'

const ChartInputPreview = lazy(() => import('./chart-input-preview'))

type Status =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'done'; message: string; notes: string[] }
  | { kind: 'error'; message: string; errors: ChartIssue[] }

function StatusCard({ status }: { status: Status }) {
  if (status.kind === 'error') {
    return (
      <Card padding={3} radius={2} tone="critical" border role="alert">
        <Stack gap={3}>
          <Text size={1}>{status.message}</Text>
          {status.errors.map((error, index) => (
            <Text key={index} size={1}>
              {error.message}
            </Text>
          ))}
        </Stack>
      </Card>
    )
  }

  if (status.kind === 'done') {
    return (
      <Card padding={3} radius={2} tone="positive" border role="status" aria-live="polite">
        <Stack gap={3}>
          <Text size={1}>{status.message}</Text>
          {status.notes.map((note, index) => (
            <Text key={index} size={1} muted>
              {note}
            </Text>
          ))}
        </Stack>
      </Card>
    )
  }

  return null
}

function IssueList({ errors }: { errors: ChartIssue[] }) {
  return (
    <Card padding={3} radius={2} tone="caution" border>
      <Stack gap={3}>
        <Text size={1} weight="semibold">
          Not shown on the site until fixed
        </Text>
        {errors.map((error, index) => (
          <Text key={index} size={1}>
            <strong>{describeIssuePath(error.path)}:</strong> {error.message}
          </Text>
        ))}
      </Stack>
    </Card>
  )
}

const writtenMessage = (rows: number, filled: string) =>
  `Wrote ${rows} ${rows === 1 ? 'row' : 'rows'} into Series and Rows.${filled ? ` Filled ${filled}.` : ''}`

/**
 * The chart block's form: the default fields, then the data tools and a live preview.
 *
 * "Paste a table" reads a range pasted from Excel or Google Sheets, or typed with commas, through `parseTable`. "Show
 * current data as text" puts the stored table in the box, to copy out, edit and paste back. "Generate from Source
 * data" sends the Source data field to the Agent Actions Prompt action as the signed-in user (one AI credit) and
 * accepts the answer only when every number in it occurs in that text (src/lib/charts/generation.ts).
 *
 * Either way the table replaces Series and Rows in one patch through the form, so it lands in the draft and document
 * history can undo it. Chart type, title, takeaway and units are filled only where they are empty: a chart type the
 * editor chose never changes. A failed paste or answer writes nothing and lists its errors. One request runs at a
 * time, as each is a credit, and its answer is merged into the chart as it is then, never patched once the block is
 * closed.
 */
export function ChartInput(props: ObjectInputProps) {
  const { onChange, readOnly, renderDefault } = props
  const chart = props.value as StoredChart | undefined
  const agentClient = useClient({ apiVersion: 'vX' })
  const agent = useMemo(() => agentClient.withConfig({ ignoreWarnings: 'experimental' }), [agentClient])

  const [draft, setDraft] = useState('')
  const [paste, setPaste] = useState<Status>({ kind: 'idle' })
  const [generation, setGeneration] = useState<Status>({ kind: 'idle' })

  const latest = useRef(chart)

  useEffect(() => {
    latest.current = chart
  }, [chart])

  const inFlight = useRef(false)
  const unmounted = useRef(false)

  useEffect(() => {
    unmounted.current = false

    return () => {
      unmounted.current = true
    }
  }, [])

  const write = useCallback(
    (table: ChartTable, suggestions?: Suggestions) => {
      const plan = planDataWrite(latest.current, table, suggestions)
      const patches: FormPatch[] = [
        setIfMissing({ _type: 'chart' }),
        ...Object.entries(plan.values).map(([field, value]) => set(value, [field])),
      ]

      onChange(patches)

      return writtenMessage(table.rows.length, listFields(plan.filled))
    },
    [onChange],
  )

  const applyPaste = useCallback(() => {
    const parsed = parseTable(draft)

    if (!parsed.ok) {
      setPaste({ kind: 'error', message: 'Nothing was written. Fix the table and apply it again:', errors: parsed.errors })
      return
    }

    setPaste({ kind: 'done', message: write(parsed.table), notes: [] })
  }, [draft, write])

  const showCurrent = useCallback(() => {
    setDraft(storedTableText(latest.current))
    setPaste({ kind: 'idle' })
  }, [])

  const source = sourceTextState(chart?.sourceText)
  const running = generation.kind === 'running'

  const generate = useCallback(async () => {
    if (inFlight.current) {
      return
    }

    const current = latest.current
    const state = sourceTextState(current?.sourceText)

    if (!state.ok) {
      setGeneration({ kind: 'error', message: state.reason, errors: [] })
      return
    }

    const chartType = isChartTypeName(current?.chartType) ? current.chartType : null

    inFlight.current = true
    setGeneration({ kind: 'running' })

    try {
      const request = buildChartDataRequest({ text: state.text, chartType, title: current?.title })
      const result = parseChartDataResponse(await agent.agent.action.prompt(request), state.text, chartType)

      if (unmounted.current) {
        return
      }

      if (!result.ok) {
        setGeneration({
          kind: 'error',
          message: 'Nothing was written. The answer did not pass the checks:',
          errors: result.errors,
        })
        return
      }

      const message = write(result.table, {
        chartType: result.chartType,
        prefix: result.prefix,
        suffix: result.suffix,
        title: result.title,
        takeaway: result.takeaway,
      })

      setGeneration({
        kind: 'done',
        message: `${message} Check every figure against Source data before publishing.`,
        notes: result.notes,
      })
    } catch (error) {
      if (!unmounted.current) {
        setGeneration({
          kind: 'error',
          message: `The AI request failed: ${error instanceof Error ? error.message : String(error)}. Try again in a minute.`,
          errors: [],
        })
      }
    } finally {
      inFlight.current = false
    }
  }, [agent, write])

  const check = useMemo(
    () => checkChart(chart?.chartType, storedTable(chart), { max: chart?.max ?? null }),
    [chart],
  )
  const previewChart = useMemo(
    () => ({
      chartType: chart?.chartType,
      title: chart?.title,
      takeaway: chart?.takeaway,
      source: chart?.source,
      prefix: chart?.prefix,
      suffix: chart?.suffix,
      max: chart?.max,
      series: chart?.series,
      rows: chart?.rows,
    }),
    [chart],
  )

  return (
    <Stack gap={5}>
      {renderDefault(props)}

      <Card padding={4} radius={2} border tone="transparent">
        <Stack gap={5}>
          <Stack gap={3}>
            <Text size={1} weight="semibold">
              Paste a table
            </Text>
            <TextArea
              value={draft}
              rows={6}
              fontSize={1}
              padding={3}
              placeholder="Paste from Excel or type a table"
              aria-label="Paste from Excel or type a table"
              spellCheck={false}
              readOnly={readOnly}
              style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', whiteSpace: 'pre', overflowX: 'auto' }}
              onChange={(event) => setDraft(event.currentTarget.value)}
            />
            <Text size={1} muted>
              First row: the series names. First column: the labels. Columns separated by tabs (as Excel copies them),
              commas or semicolons. Applying replaces Series and Rows.
            </Text>
            <Flex gap={2} wrap="wrap">
              <Button text="Apply table" tone="primary" disabled={readOnly || !draft.trim()} onClick={applyPaste} />
              <Button text="Show current data as text" mode="ghost" disabled={!hasData(chart)} onClick={showCurrent} />
            </Flex>
            <StatusCard status={paste} />
          </Stack>

          <Stack gap={3}>
            <Text size={1} weight="semibold">
              Generate from Source data
            </Text>
            <Box>
              <Button
                icon={SparklesIcon}
                text="Generate from text"
                tone="primary"
                mode="ghost"
                loading={running}
                disabled={readOnly || running || !source.ok}
                onClick={() => void generate()}
              />
            </Box>
            <Text size={1} muted>
              {source.ok
                ? 'Reads the Source data field above and builds the table from the figures it states. Replaces Series and Rows; fills chart type, title, takeaway and units only where they are empty. Uses one AI credit and can take half a minute.'
                : source.reason}
            </Text>
            <StatusCard status={generation} />
          </Stack>
        </Stack>
      </Card>

      <Stack gap={3}>
        <Text size={1} weight="semibold">
          Preview
        </Text>
        {check.ok ? (
          <Suspense
            fallback={
              <Flex padding={4} justify="center">
                <Spinner muted />
              </Flex>
            }
          >
            <ChartInputPreview chart={previewChart} />
          </Suspense>
        ) : hasData(chart) || chart?.chartType ? (
          <IssueList errors={check.errors} />
        ) : (
          <Text size={1} muted>
            Paste a table or generate one from text to see the chart.
          </Text>
        )}
      </Stack>
    </Stack>
  )
}
