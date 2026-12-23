import { Card, Flex, Spinner, Stack, Text } from '@sanity/ui'
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { type FormPatch, type ObjectInputProps, set, setIfMissing, useClient } from 'sanity'

import { chartIssueText } from '@/lib/charts/data'
import { buildChartDataRequest, parseChartDataResponse } from '@/lib/charts/generation'
import { type ChartTypeName, isChartTypeName } from '@/lib/charts/types'

import { type BuildStatus, type ChartActions, ChartActionsContext } from './chart-input-context'
import { type StoredChart, dataState, listFields, planDataWrite, sourceTextState } from './chart-input-model'

const ChartInputPreview = lazy(() => import('./chart-input-preview'))

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

function PreviewNote({ tone, children }: { tone?: 'caution'; children: string }) {
  return (
    <Card padding={4} radius={2} border tone={tone ?? 'transparent'}>
      <Text size={1} muted={!tone}>
        {children}
      </Text>
    </Card>
  )
}

export function ChartInput(props: ObjectInputProps) {
  const { onChange, renderDefault } = props
  const chart = props.value as StoredChart | undefined
  const agentClient = useClient({ apiVersion: 'vX' })
  const agent = useMemo(() => agentClient.withConfig({ ignoreWarnings: 'experimental' }), [agentClient])
  const [build, setBuild] = useState<BuildStatus>({ kind: 'idle' })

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

  const chooseType = useCallback(
    (type: ChartTypeName) => onChange([setIfMissing({ _type: 'chart' }), set(type, ['chartType'])]),
    [onChange],
  )

  const buildFromText = useCallback(async () => {
    if (inFlight.current) return

    const current = latest.current
    const state = sourceTextState(current?.data ?? '')

    if (!state.ok) {
      setBuild({ kind: 'error', message: state.reason, errors: [] })
      return
    }

    const chartType = isChartTypeName(current?.chartType) ? current.chartType : null

    inFlight.current = true
    setBuild({ kind: 'running' })

    try {
      const request = buildChartDataRequest({ text: state.text, chartType, title: current?.title })
      const result = parseChartDataResponse(await agent.agent.action.prompt(request), state.text, chartType)

      if (unmounted.current) return

      if (!result.ok) {
        setBuild({ kind: 'error', message: 'Nothing was written. The AI table did not pass the checks:', errors: result.errors })
        return
      }

      const plan = planDataWrite(latest.current, result.table, state.text, {
        chartType: result.chartType,
        prefix: result.prefix,
        suffix: result.suffix,
        title: result.title,
        takeaway: result.takeaway,
      })
      const patches: FormPatch[] = [
        setIfMissing({ _type: 'chart' }),
        ...Object.entries(plan.values).map(([field, value]) => set(value, [field])),
      ]

      onChange(patches)

      const filled = listFields(plan.filled)

      setBuild({
        kind: 'done',
        message: `Built ${plural(result.table.rows.length, 'row')} from the text${filled ? ` and filled ${filled}` : ''}. Check every figure against the original text, kept below, before publishing.`,
        notes: result.notes,
      })
    } catch (error) {
      if (!unmounted.current) {
        setBuild({
          kind: 'error',
          message: `The AI request failed: ${error instanceof Error ? error.message : String(error)}. Try again in a minute.`,
          errors: [],
        })
      }
    } finally {
      inFlight.current = false
    }
  }, [agent, onChange])

  const actions = useMemo<ChartActions>(
    () => ({ chooseType, buildFromText: () => void buildFromText(), build }),
    [build, buildFromText, chooseType],
  )

  const state = useMemo(() => dataState(chart), [chart])
  const previewChart = useMemo(
    () => ({
      chartType: chart?.chartType,
      title: chart?.title,
      takeaway: chart?.takeaway,
      source: chart?.source,
      prefix: chart?.prefix,
      suffix: chart?.suffix,
      max: chart?.max,
      series: state.kind === 'table' ? state.table.series : null,
      rows: state.kind === 'table' ? state.table.rows : null,
    }),
    [chart, state],
  )

  const preview = (() => {
    if (state.kind === 'empty') return <PreviewNote>Paste the data, or insert an example, to see the chart.</PreviewNote>
    if (state.kind !== 'table') return <PreviewNote tone="caution">Not drawn until the data reads as a table.</PreviewNote>
    if (!isChartTypeName(chart?.chartType)) return <PreviewNote>Choose a chart type to see the chart.</PreviewNote>
    if (state.problems.length > 0)
      return (
        <PreviewNote tone="caution">{`Not drawn, and not shown on the site: ${chartIssueText(state.problems[0], state.table)}`}</PreviewNote>
      )

    return (
      <Suspense
        fallback={
          <Flex padding={4} justify="center">
            <Spinner muted />
          </Flex>
        }
      >
        <ChartInputPreview chart={previewChart} />
      </Suspense>
    )
  })()

  return (
    <ChartActionsContext.Provider value={actions}>
      <Stack gap={5}>
        {renderDefault(props)}

        <Stack gap={3}>
          <Text size={1} weight="medium">
            Preview
          </Text>
          {preview}
        </Stack>
      </Stack>
    </ChartActionsContext.Provider>
  )
}
