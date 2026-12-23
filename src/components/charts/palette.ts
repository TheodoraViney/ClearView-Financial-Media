// Literal hex: Nivo's animated fills and the PDF cannot read CSS variables. Dark and light alternate for greyscale print.
export const CHART_PALETTE = [
  '#b41412',
  '#1f2b32',
  '#8fa3b5',
  '#e6a59e',
  '#5c7385',
  '#c5cfd8',
  '#7f1210',
  '#e1e7ec',
] as const

export const CHART_INK = '#1f2b32'
export const CHART_MUTED = '#706f6f'
export const CHART_RULE = '#e5e7eb'

export const chartColor = (index: number, palette: readonly string[] = CHART_PALETTE) =>
  palette[index % palette.length]

function luminance(hex: string) {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const share = Number.parseInt(hex.slice(start, start + 2), 16) / 255

    return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  })

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

export const textColorOn = (fill: string) => (luminance(fill) > 0.2 ? CHART_INK : '#ffffff')
