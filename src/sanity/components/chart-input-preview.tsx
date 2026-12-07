import { Card, Text } from '@sanity/ui'
import { Component, type CSSProperties, type ReactNode } from 'react'

import { BRANDS, brandColorVars } from '@/brands'
import { Chart, type ChartInput } from '@/components/charts'

/**
 * The site's tokens the chart reads, pinned on the preview box. Studio gets the site's stylesheet through the root
 * layout, but a token missing there, or Studio's own theme around the dialog, must not leave the figure unstyled or
 * dark: ClearView colours, since a report is a ClearView page, and Onest with the system fonts behind it.
 */
const PREVIEW_STYLE = {
  ...brandColorVars(BRANDS.clearview.colors),
  '--foreground': '#1f2b32',
  '--background': '#ffffff',
  '--color-grey': '#706f6f',
  '--color-border': '#e5e7eb',
  '--font-sans': 'var(--font-onest, ui-sans-serif), ui-sans-serif, system-ui, sans-serif',
  fontFamily: 'var(--font-sans)',
  fontSize: 16,
  lineHeight: 1.5,
  color: '#1f2b32',
  background: '#ffffff',
  textAlign: 'left',
  minWidth: 0,
  padding: 16,
  borderRadius: 4,
} as CSSProperties

class PreviewBoundary extends Component<{ resetKey: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidUpdate(previous: { resetKey: string }) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) {
      this.setState({ failed: false })
    }
  }

  render() {
    return this.state.failed ? (
      <Card padding={3} radius={2} tone="caution" border>
        <Text size={1}>The preview could not be drawn here. The chart data is saved as it is; check it on the page preview.</Text>
      </Card>
    ) : (
      this.props.children
    )
  }
}

/** The chart drawn by the site's own component. Loaded on demand, so the schema never pulls in the chart renderers. */
export default function ChartInputPreview({ chart }: { chart: ChartInput }) {
  return (
    <PreviewBoundary resetKey={JSON.stringify(chart)}>
      <div style={PREVIEW_STYLE}>
        <Chart chart={chart} />
      </div>
    </PreviewBoundary>
  )
}
