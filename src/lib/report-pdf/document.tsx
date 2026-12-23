import { Document, Image as PdfImage, Link, Page, Path, StyleSheet, Svg, Text, View } from '@react-pdf/renderer'
import type { ReactNode } from 'react'

import type { ChartLegendItem } from '@/components/charts/nivo/props'
import type { ResearchReportBody, ResearchReportBodyBlock } from '@/lib/research-report'

import type { GaugeFigureItem, PreparedFigure } from './charts'
import type { LoadedImage } from './images'
import { SvgFigure } from './svg'
import { COLORS, CONTENT_WIDTH, FIGURE_PADDING, FONT, FONT_FAMILY, PAGE } from './theme'

type TextBlock = Extract<ResearchReportBodyBlock, { _type: 'block' }>
type TableBlock = Extract<ResearchReportBodyBlock, { _type: 'table' }>
type CellBlock = NonNullable<NonNullable<NonNullable<TableBlock['rows']>[number]['cells']>[number]['value']>[number]
type InlineBlock = Pick<TextBlock | CellBlock, 'children' | 'markDefs'>

export type Chapter = { key: string; id: string; label: string; number: string }

export type Contributor = { key: string; name: string; jobTitle: string | null; company: string | null; photo: LoadedImage | null }

export type ReportDocumentProps = {
  title: string
  edition: string | null
  date: string | null
  label: string | null
  publication: { name: string; logo: LoadedImage | null } | null
  partner: { name: string; logo: LoadedImage | null } | null
  contentsHeading: string | null
  body: ResearchReportBody
  chapters: Chapter[]
  figures: Map<string, PreparedFigure>
  images: Map<string, LoadedImage>
  linkOrigin: string | null
  chapterPages: ReadonlyMap<string, number> | null
  onChapterPage: (key: string, page: number) => void
  /** The report's contributors, after the body under their heading; none when empty. */
  contributors: { heading: string | null; people: Contributor[] }
}

const styles = StyleSheet.create({
  page: {
    fontFamily: FONT_FAMILY,
    fontSize: FONT.body,
    lineHeight: FONT.lineHeight,
    color: COLORS.ink,
    paddingTop: PAGE.marginTop,
    paddingBottom: PAGE.marginBottom,
    paddingHorizontal: PAGE.marginX,
  },
  titlePage: {
    fontFamily: FONT_FAMILY,
    color: COLORS.ink,
    padding: PAGE.marginX,
    paddingTop: 64,
    paddingBottom: 56,
  },
  titleTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 36 },
  titleLabel: { fontSize: 8.5, fontWeight: 600, letterSpacing: 1.2, textTransform: 'uppercase', color: COLORS.grey },
  titleMain: { marginTop: 'auto', marginBottom: 'auto', paddingTop: 72 },
  titleBar: { width: 56, height: 4, backgroundColor: COLORS.accent, marginBottom: 22 },
  titleEdition: {
    fontSize: 10.5,
    fontWeight: 600,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: COLORS.accent,
    marginBottom: 12,
  },
  titleText: { fontSize: 34, fontWeight: 600, lineHeight: 1.14, letterSpacing: -0.6, maxWidth: 440 },
  titleDate: { fontSize: 11, color: COLORS.grey, marginTop: 20 },
  titleBottom: {
    borderTopWidth: 1,
    borderTopColor: COLORS.rule,
    paddingTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  partnerLabel: { fontSize: 8.5, color: COLORS.grey, marginBottom: 8 },
  partnerName: { fontSize: 12, fontWeight: 600 },
  header: {
    position: 'absolute',
    top: 32,
    left: PAGE.marginX,
    right: PAGE.marginX,
    height: 26,
    paddingBottom: 8,
    borderBottomWidth: 0.75,
    borderBottomColor: COLORS.rule,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  headerText: { fontSize: 8, fontWeight: 600, color: COLORS.grey },
  footer: {
    position: 'absolute',
    top: PAGE.height - 46,
    left: PAGE.marginX,
    right: PAGE.marginX,
    flexDirection: 'row',
    justifyContent: 'space-between',
    // No alignItems: 'center' here. With it, a fixed footer on a report of more than about ten pages fails the render
    // ("unsupported number: 1.0368e21").
    fontSize: 7.5,
    color: COLORS.grey,
  },
  footerTitle: { maxWidth: CONTENT_WIDTH - 60, maxLines: 1, textOverflow: 'ellipsis' },
  footerPage: { fontWeight: 600, color: COLORS.ink },
  contentsHeading: { fontSize: 22, fontWeight: 600, lineHeight: 1.2, marginBottom: 24 },
  contentsRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    paddingVertical: 9,
    borderBottomWidth: 0.75,
    borderBottomColor: COLORS.rule,
  },
  contentsNumber: { width: 30, fontSize: 9, fontWeight: 600, color: COLORS.accent },
  contentsTitle: { flex: 1, fontSize: 11.5, fontWeight: 500, lineHeight: 1.35, paddingRight: 16 },
  contentsPage: { width: 30, textAlign: 'right', fontSize: 10, color: COLORS.grey },
  chapter: { marginBottom: 20 },
  chapterNumber: { fontSize: 9, fontWeight: 600, letterSpacing: 1.2, color: COLORS.accent, marginBottom: 8 },
  chapterTitle: { fontSize: 22, fontWeight: 600, lineHeight: 1.2, letterSpacing: -0.3 },
  chapterRule: { width: 40, height: 3, backgroundColor: COLORS.accent, marginTop: 14 },
  contributorsHeading: { fontSize: 22, fontWeight: 600, lineHeight: 1.2, letterSpacing: -0.3, marginBottom: 20 },
  contributor: {
    flexDirection: 'row',
    paddingVertical: 10,
    borderBottomWidth: 0.75,
    borderBottomColor: COLORS.rule,
  },
  contributorPhoto: { width: 36, height: 36, borderRadius: 18, objectFit: 'cover', marginRight: 12 },
  contributorText: { flex: 1, justifyContent: 'center' },
  contributorName: { fontSize: 11, fontWeight: 600, lineHeight: 1.3 },
  contributorRole: { fontSize: 9, color: COLORS.grey, lineHeight: 1.35, marginTop: 2 },
  h3: { fontSize: 13.5, fontWeight: 600, lineHeight: 1.3, marginTop: 14, marginBottom: 6 },
  h4: { fontSize: 11, fontWeight: 600, lineHeight: 1.35, marginTop: 12, marginBottom: 4 },
  paragraph: { marginBottom: 9 },
  quote: {
    marginVertical: 12,
    paddingLeft: 14,
    borderLeftWidth: 2.5,
    borderLeftColor: COLORS.accent,
    fontSize: 13,
    fontWeight: 500,
    lineHeight: 1.45,
  },
  listItem: { flexDirection: 'row', marginBottom: 5 },
  listMarker: { width: 16, color: COLORS.accent, fontWeight: 600 },
  listText: { flex: 1 },
  link: { color: COLORS.accent, textDecoration: 'underline' },
  figure: {
    marginVertical: 14,
    padding: FIGURE_PADDING,
    borderWidth: 0.75,
    borderColor: COLORS.rule,
    borderRadius: 3,
  },
  figureNumber: { fontSize: FONT.caption, fontWeight: 600, letterSpacing: 0.8, textTransform: 'uppercase', color: COLORS.accent },
  figureTitle: { fontSize: 11.5, fontWeight: 600, lineHeight: 1.3, marginTop: 4 },
  figureTakeaway: { fontSize: 9.5, lineHeight: 1.45, color: COLORS.grey, marginTop: 4 },
  figureBody: { marginTop: 12 },
  figureSource: {
    fontSize: FONT.caption,
    color: COLORS.grey,
    marginTop: 12,
    paddingTop: 8,
    borderTopWidth: 0.75,
    borderTopColor: COLORS.rule,
  },
  legend: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', marginRight: 14, marginBottom: 4 },
  legendText: { fontSize: FONT.small, color: COLORS.grey, lineHeight: 1.3 },
  legendSide: { flex: 1, marginLeft: 28 },
  legendSideItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    borderBottomWidth: 0.5,
    borderBottomColor: COLORS.rule,
  },
  legendValue: { fontSize: FONT.small, fontWeight: 600, color: COLORS.ink, marginLeft: 'auto', paddingLeft: 10 },
  gauges: { flexDirection: 'row', justifyContent: 'center' },
  gauge: { width: 150, alignItems: 'center', paddingHorizontal: 12 },
  gaugeRule: { borderLeftWidth: 0.75, borderLeftColor: COLORS.rule },
  gaugeArch: { width: 120, height: 66 },
  gaugeValue: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: 600,
    lineHeight: 1,
  },
  gaugeLabel: { fontSize: FONT.small, color: COLORS.grey, marginTop: 8, textAlign: 'center' },
  table: { marginVertical: 14, borderTopWidth: 1, borderTopColor: COLORS.ink },
  tableRow: { flexDirection: 'row', borderBottomWidth: 0.75, borderBottomColor: COLORS.rule },
  tableHeaderRow: { backgroundColor: COLORS.subtle, borderBottomColor: COLORS.rulePlus },
  tableCell: { flex: 1, paddingVertical: 6, paddingHorizontal: 6, fontSize: 9, lineHeight: 1.4 },
  tableHeaderCell: { fontWeight: 600 },
  image: { marginVertical: 14 },
  media: { marginBottom: 9, fontSize: 9, color: COLORS.grey },
})

const plainText = (block: InlineBlock) => (block.children ?? []).map((child) => child.text ?? '').join('')

const SAFE_SCHEME = /^(https?:|mailto:|tel:)/i

function safeHref(href: string | undefined, origin: string | null): string | null {
  const value = href?.trim()

  if (!value) return null
  if (SAFE_SCHEME.test(value)) return value
  if (origin && value.startsWith('/') && !value.startsWith('//')) return `${origin}${value}`

  return null
}

function Inline({ block, origin }: { block: InlineBlock; origin: string | null }) {
  const definitions = new Map((block.markDefs ?? []).map((definition) => [definition._key, definition]))

  return (block.children ?? []).map((span) => {
    const marks = span.marks ?? []
    const style = {
      fontWeight: marks.includes('strong') ? 600 : undefined,
      fontFamily: marks.includes('code') ? 'Courier' : undefined,
      textDecoration: marks.includes('underline') ? 'underline' : marks.includes('strike-through') ? 'line-through' : undefined,
    } as const
    const href = safeHref(
      marks.map((mark) => definitions.get(mark)).find((definition) => definition?._type === 'link')?.href,
      origin,
    )

    return href ? (
      <Link key={span._key} src={href} style={[styles.link, style]}>
        {span.text ?? ''}
      </Link>
    ) : (
      <Text key={span._key} style={style}>
        {span.text ?? ''}
      </Text>
    )
  })
}

function Logo({ image, height, maxWidth }: { image: LoadedImage; height: number; maxWidth: number }) {
  const ratio = image.width / image.height
  const width = Math.min(maxWidth, height * ratio)

  return <PdfImage src={{ data: image.data, format: image.format }} style={{ width, height: width / ratio }} />
}

function TitlePage({ title, edition, date, label, publication, partner }: ReportDocumentProps) {
  return (
    <Page size="A4" style={styles.titlePage}>
      <View style={{ flex: 1 }}>
        <View style={styles.titleTop}>
          {publication?.logo ? (
            <Logo image={publication.logo} height={30} maxWidth={230} />
          ) : (
            <Text style={styles.partnerName}>{publication?.name ?? ''}</Text>
          )}
          {label && <Text style={styles.titleLabel}>{label}</Text>}
        </View>
        <View style={styles.titleMain}>
          <View style={styles.titleBar} />
          {edition && <Text style={styles.titleEdition}>{edition}</Text>}
          <Text style={styles.titleText}>{title}</Text>
          {date && <Text style={styles.titleDate}>{date}</Text>}
        </View>
        {partner && (
          <View style={styles.titleBottom}>
            <View>
              <Text style={styles.partnerLabel}>In partnership with</Text>
              {partner.logo ? (
                <Logo image={partner.logo} height={44} maxWidth={180} />
              ) : (
                <Text style={styles.partnerName}>{partner.name}</Text>
              )}
            </View>
          </View>
        )}
      </View>
    </Page>
  )
}

function RunningHeader({ publication, partner }: Pick<ReportDocumentProps, 'publication' | 'partner'>) {
  return (
    <View fixed style={styles.header}>
      {publication?.logo ? (
        <Logo image={publication.logo} height={13} maxWidth={150} />
      ) : (
        <Text style={styles.headerText}>{publication?.name ?? ''}</Text>
      )}
      {partner?.logo ? (
        <Logo image={partner.logo} height={18} maxWidth={90} />
      ) : (
        <Text style={styles.headerText}>{partner?.name ?? ''}</Text>
      )}
    </View>
  )
}

function RunningFooter({ title }: { title: string }) {
  return (
    <View fixed style={styles.footer}>
      <Text style={styles.footerTitle}>{title}</Text>
      <Text style={styles.footerPage} render={({ pageNumber }) => String(pageNumber)} />
    </View>
  )
}

function Contents({ heading, chapters, pages }: { heading: string | null; chapters: Chapter[]; pages: ReadonlyMap<string, number> | null }) {
  return (
    <View>
      {heading && <Text style={styles.contentsHeading}>{heading}</Text>}
      {chapters.map((chapter) => (
        <View key={chapter.key} style={styles.contentsRow} wrap={false}>
          <Text style={styles.contentsNumber}>{chapter.number}</Text>
          <Link src={`#${chapter.id}`} style={[styles.contentsTitle, { color: COLORS.ink, textDecoration: 'none' }]}>
            {chapter.label}
          </Link>
          <Text style={styles.contentsPage}>{pages?.get(chapter.key) ?? ''}</Text>
        </View>
      ))}
    </View>
  )
}

function LegendSwatch({ item, shape }: { item: ChartLegendItem; shape: 'square' | 'line' }) {
  return (
    <View
      style={
        shape === 'line'
          ? { width: 14, height: 2, borderRadius: 1, backgroundColor: item.color, marginRight: 6 }
          : { width: 8, height: 8, borderRadius: 1.5, backgroundColor: item.color, marginRight: 6 }
      }
    />
  )
}

const GAUGE_ARC = 'M 6 60 A 54 54 0 0 1 114 60'

function gaugeArc(percent: number): string {
  const angle = Math.PI * (1 - percent / 100)

  return `M 6 60 A 54 54 0 0 1 ${(60 + 54 * Math.cos(angle)).toFixed(2)} ${(60 - 54 * Math.sin(angle)).toFixed(2)}`
}

function Gauge({ gauge, rule }: { gauge: GaugeFigureItem; rule: boolean }) {
  return (
    <View style={rule ? [styles.gauge, styles.gaugeRule] : styles.gauge}>
      <View style={styles.gaugeArch}>
        <Svg width={120} height={66} viewBox="0 0 120 66">
          <Path d={GAUGE_ARC} fill="none" stroke={COLORS.light} strokeWidth={10} strokeLinecap="round" />
          {gauge.percent > 0 && (
            <Path d={gaugeArc(gauge.percent)} fill="none" stroke={COLORS.accent} strokeWidth={10} strokeLinecap="round" />
          )}
        </Svg>
        <Text style={[styles.gaugeValue, { color: gauge.current ? COLORS.accent : COLORS.ink }]}>{gauge.value}</Text>
      </View>
      <Text style={styles.gaugeLabel}>{gauge.label}</Text>
    </View>
  )
}

function FigureDrawing({ figure }: { figure: PreparedFigure }) {
  if (figure.kind === 'gauge') {
    return (
      <View style={styles.gauges}>
        {figure.gauges.map((gauge, index) => (
          <Gauge key={gauge.key} gauge={gauge} rule={index > 0} />
        ))}
      </View>
    )
  }

  const shape = figure.type === 'line' ? 'line' : 'square'

  if (figure.type === 'pie') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <SvgFigure svg={figure.svg} width={figure.width} />
        {figure.legend && (
          <View style={styles.legendSide}>
            {figure.legend.map((item) => (
              <View key={item.key} style={styles.legendSideItem}>
                <LegendSwatch item={item} shape={shape} />
                <Text style={styles.legendText}>{item.label}</Text>
                {item.value && <Text style={styles.legendValue}>{item.value}</Text>}
              </View>
            ))}
          </View>
        )}
      </View>
    )
  }

  return (
    <View>
      {figure.legend && (
        <View style={styles.legend}>
          {figure.legend.map((item) => (
            <View key={item.key} style={styles.legendItem}>
              <LegendSwatch item={item} shape={shape} />
              <Text style={styles.legendText}>{item.label}</Text>
            </View>
          ))}
        </View>
      )}
      <SvgFigure svg={figure.svg} width={figure.width} />
    </View>
  )
}

function Figure({ figure }: { figure: PreparedFigure }) {
  return (
    <View style={styles.figure} wrap={false}>
      <Text style={styles.figureNumber}>Figure {figure.number}</Text>
      {figure.title && <Text style={styles.figureTitle}>{figure.title}</Text>}
      {figure.takeaway && <Text style={styles.figureTakeaway}>{figure.takeaway}</Text>}
      <View style={styles.figureBody}>
        <FigureDrawing figure={figure} />
      </View>
      {figure.source && <Text style={styles.figureSource}>Source: {figure.source.replace(/^source:\s*/i, '')}</Text>}
    </View>
  )
}

const NUMERIC_CELL = /^[-+(]?[A-Za-z]{0,3}[£$€¥]?\s?\d[\d.,]*\s?(%|[A-Za-z]{1,4})?\)?$/

function isNumericColumn(rows: NonNullable<TableBlock['rows']>, column: number, headerRows: number): boolean {
  const texts = rows
    .slice(headerRows)
    .map((row) => (row.cells?.[column]?.value ?? []).map(plainText).join(' ').trim())
    .filter(Boolean)

  return texts.length > 0 && texts.every((text) => NUMERIC_CELL.test(text))
}

function Table({ block, origin }: { block: TableBlock; origin: string | null }) {
  const rows = block.rows ?? []
  const columns = Math.max(0, ...rows.map((row) => row.cells?.length ?? 0))
  const headerRows = block.headerRows ?? 0
  const numeric = Array.from({ length: columns }, (_, column) => column > 0 && isNumericColumn(rows, column, headerRows))

  if (columns === 0) return null

  return (
    <View style={styles.table}>
      {rows.map((row, rowIndex) => {
        const header = rowIndex < headerRows

        return (
          <View key={row._key} style={header ? [styles.tableRow, styles.tableHeaderRow] : styles.tableRow} wrap={false}>
            {Array.from({ length: columns }, (_, column) => {
              const cell = row.cells?.[column]

              return (
                <View
                  key={cell?._key ?? column}
                  style={[styles.tableCell, header ? styles.tableHeaderCell : {}, { textAlign: numeric[column] ? 'right' : 'left' }]}
                >
                  {(cell?.value ?? []).map((paragraph) => (
                    <Text key={paragraph._key}>
                      <Inline block={paragraph} origin={origin} />
                    </Text>
                  ))}
                </View>
              )
            })}
          </View>
        )
      })}
    </View>
  )
}

function listMarker(type: 'bullet' | 'number', index: number) {
  return type === 'number' ? `${index}.` : '•'
}

type Node = { key: string; chapter: boolean; element: ReactNode }

function bodyNodes(props: ReportDocumentProps): Node[] {
  const { body, figures, images, linkOrigin: origin, onChapterPage } = props
  const chapters = new Map(props.chapters.map((chapter) => [chapter.key, chapter]))
  const nodes: Node[] = []
  const counters: { type: string; count: number }[] = []

  for (const block of body) {
    if (block._type !== 'block' || !block.listItem) counters.length = 0

    switch (block._type) {
      case 'block': {
        const text = plainText(block)

        if (!text.trim()) break

        if (block.listItem) {
          const level = Math.max(1, block.level ?? 1)

          const previous = counters[level - 1]

          counters.length = level
          counters[level - 1] = { type: block.listItem, count: previous?.type === block.listItem ? previous.count + 1 : 1 }
          nodes.push({
            key: block._key,
            chapter: false,
            element: (
              <View key={block._key} style={[styles.listItem, { marginLeft: (level - 1) * 16 }]}>
                <Text style={styles.listMarker}>{listMarker(block.listItem, counters[level - 1].count)}</Text>
                <Text style={styles.listText}>
                  <Inline block={block} origin={origin} />
                </Text>
              </View>
            ),
          })
          break
        }

        const chapter = block.style === 'h2' ? chapters.get(block._key) : undefined

        nodes.push({
          key: block._key,
          chapter: Boolean(chapter),
          element: chapter ? (
            <View key={block._key} id={chapter.id} style={styles.chapter} wrap={false}>
              <Text
                render={({ pageNumber }) => {
                  onChapterPage(block._key, pageNumber)

                  return null
                }}
              />
              <Text style={styles.chapterNumber}>{chapter.number}</Text>
              <Text style={styles.chapterTitle}>{text}</Text>
              <View style={styles.chapterRule} />
            </View>
          ) : block.style === 'h3' || block.style === 'h4' ? (
            <Text key={block._key} style={styles[block.style]} minPresenceAhead={64}>
              {text}
            </Text>
          ) : block.style === 'blockquote' ? (
            <View key={block._key} style={styles.quote} wrap={false}>
              <Text>
                <Inline block={block} origin={origin} />
              </Text>
            </View>
          ) : (
            <Text key={block._key} style={styles.paragraph}>
              <Inline block={block} origin={origin} />
            </Text>
          ),
        })
        break
      }
      case 'chart': {
        const figure = figures.get(block._key)

        if (figure) nodes.push({ key: block._key, chapter: false, element: <Figure key={block._key} figure={figure} /> })
        break
      }
      case 'table':
        nodes.push({ key: block._key, chapter: false, element: <Table key={block._key} block={block} origin={origin} /> })
        break
      case 'image': {
        const image = images.get(block._key)

        if (image) {
          const height = Math.min((CONTENT_WIDTH * image.height) / image.width, PAGE.height * 0.6)

          nodes.push({
            key: block._key,
            chapter: false,
            element: (
              <View key={block._key} style={styles.image} wrap={false}>
                <PdfImage
                  src={{ data: image.data, format: image.format }}
                  style={{ width: (height * image.width) / image.height, height, alignSelf: 'center' }}
                />
              </View>
            ),
          })
        }
        break
      }
      case 'videoFile': {
        const href = safeHref(block.url ?? undefined, null)

        if (href) {
          nodes.push({
            key: block._key,
            chapter: false,
            element: (
              <Text key={block._key} style={styles.media}>
                {`${block.title?.trim() || 'Video'}: `}
                <Link src={href} style={styles.link}>
                  {href}
                </Link>
              </Text>
            ),
          })
        }
        break
      }
      default:
        break
    }
  }

  return nodes
}

/** The contributors after the report body: their heading, then one row each with the photo, name and role. */
function Contributors({ heading, people }: ReportDocumentProps['contributors']) {
  return (
    <View break>
      {heading && <Text style={styles.contributorsHeading}>{heading}</Text>}
      {people.map((person) => {
        const role = [person.jobTitle, person.company].filter(Boolean).join(', ')

        return (
          <View key={person.key} style={styles.contributor} wrap={false}>
            {person.photo && (
              <PdfImage src={{ data: person.photo.data, format: person.photo.format }} style={styles.contributorPhoto} />
            )}
            <View style={styles.contributorText}>
              <Text style={styles.contributorName}>{person.name}</Text>
              {role && <Text style={styles.contributorRole}>{role}</Text>}
            </View>
          </View>
        )
      })}
    </View>
  )
}

export function ReportDocument(props: ReportDocumentProps) {
  const nodes = bodyNodes(props)
  const contents = props.chapters.length > 0

  return (
    <Document title={props.title} author={props.publication?.name} subject={props.edition ?? undefined} language="en-GB">
      <TitlePage {...props} />
      <Page size="A4" style={styles.page}>
        <RunningHeader publication={props.publication} partner={props.partner} />
        <RunningFooter title={props.title} />
        {contents && (
          <Contents heading={props.contentsHeading} chapters={props.chapters} pages={props.chapterPages} />
        )}
        {nodes.map((node, index) =>
          (index === 0 ? contents : node.chapter) ? (
            <View key={node.key} break>
              {node.element}
            </View>
          ) : (
            node.element
          ),
        )}
        {props.contributors.people.length > 0 && <Contributors {...props.contributors} />}
      </Page>
    </Document>
  )
}
