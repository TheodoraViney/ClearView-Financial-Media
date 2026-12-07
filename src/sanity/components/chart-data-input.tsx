import { CheckmarkCircleIcon } from '@sanity/icons/CheckmarkCircle'
import { ErrorOutlineIcon } from '@sanity/icons/ErrorOutline'
import { SparklesIcon } from '@sanity/icons/Sparkles'
import { WarningOutlineIcon } from '@sanity/icons/WarningOutline'
import { Box, Button, Card, Flex, Stack, Text, TextArea } from '@sanity/ui'
import { type ComponentType, type ReactNode, useContext, useMemo } from 'react'
import { type StringInputProps, set, useFormValue } from 'sanity'

import { chartIssueText, describeChartTable } from '@/lib/charts/data'
import { CHART_TYPE_LABELS, type ChartIssue, isChartTypeName } from '@/lib/charts/types'

import { ChartActionsContext } from './chart-input-context'
import { type StoredChart, dataState, exampleData, sourceTextState, typeSuggestion } from './chart-input-model'

const MONOSPACE = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'

const PLACEHOLDER = ',2025,2026\nEquities,42,44\nFixed income,28,25\nAlternatives,18,21'

const MAX_SHOWN_ERRORS = 3

const lowerType = (label: string) => label.charAt(0).toLowerCase() + label.slice(1)

function StatusLine({ icon: Icon, tone, children }: { icon: ComponentType; tone: 'positive' | 'caution' | 'critical' | 'default'; children: ReactNode }) {
  return (
    <Card tone={tone} radius={2} padding={3} border>
      <Flex gap={3} align="flex-start">
        <Text size={1}>
          <Icon />
        </Text>
        <Stack gap={3} flex={1}>
          {children}
        </Stack>
      </Flex>
    </Card>
  )
}

function Issues({ issues, table }: { issues: ChartIssue[]; table?: Parameters<typeof chartIssueText>[1] }) {
  const shown = issues.slice(0, MAX_SHOWN_ERRORS)
  const more = issues.length - shown.length

  return (
    <>
      {shown.map((issue, index) => (
        <Text key={index} size={1}>
          {chartIssueText(issue, table)}
        </Text>
      ))}
      {more > 0 ? (
        <Text size={1} muted>
          And {more} more.
        </Text>
      ) : null}
    </>
  )
}

/**
 * The chart's Data field: the table as text in a monospace box, read as the editor types (src/lib/charts/data.ts),
 * with a one-line status under it and the action that fits what the box holds: insert the chart type's example into
 * an empty box, take the chart type the table suggests, or build the table from a paragraph by AI. The last two write
 * other fields of the chart, so the chart input (chart-input.tsx) runs them. A pasted range keeps its columns on one
 * line each; any other text wraps, as JSON and paragraphs come as one long line.
 */
export function ChartDataInput(props: StringInputProps) {
  const { elementProps, onChange, readOnly, path } = props
  const chart = useFormValue(path.slice(0, -1)) as StoredChart | undefined
  const actions = useContext(ChartActionsContext)
  const state = useMemo(() => dataState(chart), [chart])
  const suggestion = typeSuggestion(chart, state)
  const chartType = isChartTypeName(chart?.chartType) ? chart.chartType : null
  const lines = (props.value ?? '').split('\n').length
  const build = actions?.build ?? { kind: 'idle' }
  const running = build.kind === 'running'

  const suggest = suggestion && actions ? (
    <Flex gap={2} align="center" wrap="wrap">
      <Text size={1}>Looks like a {lowerType(CHART_TYPE_LABELS[suggestion])} chart.</Text>
      <Button
        mode="ghost"
        fontSize={1}
        padding={2}
        text={`Use ${lowerType(CHART_TYPE_LABELS[suggestion])}`}
        disabled={readOnly}
        onClick={() => actions.chooseType(suggestion)}
      />
    </Flex>
  ) : null

  const status = (() => {
    switch (state.kind) {
      case 'empty':
        return (
          <Flex gap={3} align="center" wrap="wrap">
            <Button
              mode="ghost"
              fontSize={1}
              padding={2}
              text={chartType ? `Insert ${lowerType(CHART_TYPE_LABELS[chartType])} example` : 'Insert example'}
              disabled={readOnly || !chartType}
              onClick={() => chartType && onChange(set(exampleData(chartType)))}
            />
            <Text size={1} muted>
              {chartType ? 'Fills the box with sample data to replace with your own.' : 'Choose a chart type to insert its example.'}
            </Text>
          </Flex>
        )
      case 'table':
        return state.problems.length && chartType ? (
          <StatusLine icon={WarningOutlineIcon} tone="caution">
            <Text size={1} muted>
              {describeChartTable(state.table)}
            </Text>
            <Issues issues={state.problems} table={state.table} />
          </StatusLine>
        ) : (
          <StatusLine icon={CheckmarkCircleIcon} tone="positive">
            <Text size={1}>{describeChartTable(state.table)}</Text>
            {suggest}
          </StatusLine>
        )
      case 'invalid':
        return (
          <StatusLine icon={ErrorOutlineIcon} tone="critical">
            <Issues issues={state.errors} />
          </StatusLine>
        )
      case 'text': {
        const source = sourceTextState(state.text)

        return (
          <StatusLine icon={SparklesIcon} tone="default">
            <Text size={1}>This is text, not a table yet. Paste a table, or let AI build one from the figures in it.</Text>
            {actions ? (
              <Box>
                <Button
                  icon={SparklesIcon}
                  text="Build the table from this text"
                  tone="primary"
                  fontSize={1}
                  padding={3}
                  loading={running}
                  disabled={readOnly || running || !source.ok}
                  onClick={actions.buildFromText}
                />
              </Box>
            ) : null}
            <Text size={1} muted>
              {source.ok
                ? 'Uses only figures the text states, and fills chart type, title and units where they are empty. One AI credit, about half a minute.'
                : source.reason}
            </Text>
          </StatusLine>
        )
      }
    }
  })()

  return (
    <Stack gap={3}>
      <TextArea
        {...elementProps}
        rows={Math.min(Math.max(lines + 1, 6), 16)}
        fontSize={1}
        padding={3}
        placeholder={PLACEHOLDER}
        spellCheck={false}
        style={{
          ...elementProps.style,
          fontFamily: MONOSPACE,
          tabSize: 16,
          ...((props.value ?? '').includes('\t') ? { whiteSpace: 'pre', overflowX: 'auto' } : { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }),
        }}
      />
      {status}
      {build.kind === 'done' ? (
        <StatusLine icon={CheckmarkCircleIcon} tone="positive">
          <Text size={1}>{build.message}</Text>
          {build.notes.map((note, index) => (
            <Text key={index} size={1} muted>
              {note}
            </Text>
          ))}
        </StatusLine>
      ) : null}
      {build.kind === 'error' ? (
        <StatusLine icon={ErrorOutlineIcon} tone="critical">
          <Text size={1}>{build.message}</Text>
          <Issues issues={build.errors} />
        </StatusLine>
      ) : null}
    </Stack>
  )
}
