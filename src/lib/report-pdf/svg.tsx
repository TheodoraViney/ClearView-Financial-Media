import { Circle, G, Line, Path, Rect, Svg, Text, Tspan } from '@react-pdf/renderer'
import type { ComponentType, ReactNode } from 'react'

import { FONT_FAMILY } from './theme'

/** An element of SVG markup as React's static renderer writes it: double-quoted attributes, escaped text. */
export type SvgNode = { tag: string; attrs: Record<string, string>; children: (SvgNode | string)[] }

const TOKEN = /<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>|([^<]+)/g
const ATTRIBUTE = /([^\s=]+)="([^"]*)"/g
const ENTITY = /&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const decode = (value: string) =>
  value.replace(ENTITY, (_, hex: string, dec: string, name: string) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : NAMED[name.toLowerCase()],
  )

/** The element tree of `markup`, or null when it has no root `svg` element. */
export function parseSvg(markup: string): SvgNode | null {
  const root: SvgNode = { tag: '#root', attrs: {}, children: [] }
  const stack = [root]

  for (const [, closing, tag, rawAttrs, selfClosing, text] of markup.matchAll(TOKEN)) {
    const parent = stack[stack.length - 1]

    if (text !== undefined) {
      if (text.trim()) parent.children.push(decode(text))
    } else if (closing) {
      if (stack.length > 1) stack.pop()
    } else {
      const attrs = Object.fromEntries([...rawAttrs.matchAll(ATTRIBUTE)].map(([, name, value]) => [name, decode(value)]))
      const node: SvgNode = { tag: tag.toLowerCase(), attrs, children: [] }

      parent.children.push(node)
      if (!selfClosing) stack.push(node)
    }
  }

  const svg = root.children[0]

  return typeof svg === 'object' && svg.tag === 'svg' ? svg : null
}

const ELEMENTS = { g: G, rect: Rect, line: Line, path: Path, circle: Circle, text: Text, tspan: Tspan } as const

type ElementName = keyof typeof ELEMENTS

const isElement = (tag: string): tag is ElementName => tag in ELEMENTS

const NUMERIC = new Set([
  'x', 'y', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'opacity', 'fillOpacity',
  'strokeOpacity', 'strokeWidth', 'fontSize', 'fontWeight',
])

const PASSED = new Set([
  ...NUMERIC, 'd', 'fill', 'stroke', 'transform', 'textAnchor', 'dominantBaseline', 'strokeLinecap', 'strokeLinejoin',
  'strokeDasharray', 'fillRule', 'fontFamily',
])

const camel = (name: string) => name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())

function styleDeclarations(style: string | undefined): [string, string][] {
  return (style ?? '')
    .split(';')
    .map((declaration) => declaration.split(':').map((part) => part.trim()))
    .filter((parts): parts is [string, string] => parts.length === 2 && Boolean(parts[0]) && Boolean(parts[1]))
}

/** The node's presentation as React-PDF props: attributes, then its inline style over them, as CSS cascades. */
function toProps(node: SvgNode): Record<string, string | number> {
  const props: Record<string, string | number> = {}
  const declarations = [...Object.entries(node.attrs).filter(([name]) => name !== 'style'), ...styleDeclarations(node.attrs.style)]

  for (const [name, raw] of declarations) {
    const key = camel(name)

    if (!PASSED.has(key)) continue

    const value = key === 'fontWeight' && raw === 'bold' ? '700' : raw.replace(/px$/, '')

    props[key] = NUMERIC.has(key) && Number.isFinite(Number(value)) ? Number(value) : value
  }

  for (const key of ['fill', 'stroke'] as const) {
    if (props[key] === 'transparent') props[key] = 'none'
  }

  if (node.tag === 'text' || node.tag === 'tspan' || 'fontFamily' in props) props.fontFamily = FONT_FAMILY

  return props
}

const invisible = (props: Record<string, string | number>) =>
  props.opacity === 0 || ((props.fill === 'none' || props.fill === undefined) && (props.stroke === undefined || props.stroke === 'none'))

function toElement(node: SvgNode | string, key: string): ReactNode {
  if (typeof node === 'string' || !isElement(node.tag)) return null

  const props = toProps(node)

  if (node.tag === 'rect' && invisible(props)) return null

  if (node.tag === 'text' || node.tag === 'tspan') {
    const spans = node.children.map((child, index) =>
      typeof child === 'string' ? (
        <Tspan key={index}>{child}</Tspan>
      ) : child.tag === 'tspan' ? (
        toElement(child, String(index))
      ) : null,
    )

    if (node.tag === 'tspan') {
      const text = node.children.filter((child): child is string => typeof child === 'string').join('')

      return (
        <Tspan key={key} {...props}>
          {text}
        </Tspan>
      )
    }

    return (
      <Text key={key} {...props}>
        {spans}
      </Text>
    )
  }

  const Element = ELEMENTS[node.tag] as ComponentType<Record<string, unknown> & { children?: ReactNode }>

  return (
    <Element key={key} {...props}>
      {node.children.map((child, index) => toElement(child, String(index)))}
    </Element>
  )
}

/** Room beside the drawing, in its own pixels: a tick label may run a little past the estimate the layout was made with. */
const GUTTER = 16

/**
 * An SVG tree drawn with React-PDF's vector primitives at `width` points, scaled from its own pixel size. Only what
 * Nivo writes is carried: groups, rects, lines, paths, circles and text with tspans, with their transforms, fills,
 * strokes and opacities. Text takes the report font.
 */
export function SvgFigure({ svg, width }: { svg: SvgNode; width: number }) {
  const sourceWidth = Number(svg.attrs.width) + GUTTER * 2
  const sourceHeight = Number(svg.attrs.height) + GUTTER

  return (
    <Svg
      width={width}
      height={(width * sourceHeight) / sourceWidth}
      viewBox={`${-GUTTER} ${-GUTTER / 2} ${sourceWidth} ${sourceHeight}`}
    >
      {svg.children.map((child, index) => toElement(child, String(index)))}
    </Svg>
  )
}
