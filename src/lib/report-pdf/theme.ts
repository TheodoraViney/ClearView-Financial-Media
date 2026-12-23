export const PAGE = {
  width: 595.28,
  height: 841.89,
  marginX: 56,
  marginTop: 84,
  marginBottom: 72,
} as const

export const CONTENT_WIDTH = PAGE.width - PAGE.marginX * 2

export const COLORS = {
  ink: '#1f2b32',
  grey: '#706f6f',
  accent: '#b41412',
  rule: '#e5e7eb',
  rulePlus: '#dbdde0',
  light: '#ededed',
  subtle: '#fafafa',
} as const

export const FONT_FAMILY = 'Onest'

export const FONT = {
  body: 10,
  small: 8.5,
  caption: 8,
  lineHeight: 1.55,
} as const

export const FIGURE_PADDING = 16

export const FIGURE_WIDTH = CONTENT_WIDTH - FIGURE_PADDING * 2
