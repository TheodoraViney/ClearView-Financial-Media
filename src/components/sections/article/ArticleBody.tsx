import {
  PortableText,
  stegaClean,
  type PortableTextBlock,
  type PortableTextComponents,
  type PortableTextProps,
} from 'next-sanity'

import { AD_SLOT_FITS, AD_SLOT_UNSET, AdSlot } from '@/components/ui/AdSlot'
import { ConsentEmbed, type EmbedConsentCopy } from '@/components/ui/ConsentEmbed.client'
import { DefinitionList } from '@/components/ui/DefinitionList'
import { Figure } from '@/components/ui/Figure'
import { Media } from '@/components/ui/Media'
import { PullQuote } from '@/components/ui/PullQuote'
import { cx } from '@/components/ui/cx'
import { adPositionLabel, type AdUnitView } from '@/lib/gam'
import { HEADING_LEVELS, type HeadingLevel, isHeadingLevel } from '@/lib/headings'
import { safeHref } from '@/lib/links'
import { toImage } from '@/sanity/image'

import { GeneratedInfographic } from './GeneratedInfographic'

// Body images span the text column: 728px from the header breakpoint at the widest, the viewport below it.
const IMAGE_SIZES = '(min-width: 75rem) 864px, 100vw'

// Vimeo: digits, or showcase/digits. Issuu: a 32-character pubId, or {user}/{document}. The same rules as the schema,
// checked again here because the Content API accepts writes that never ran Studio validation.
function embedSrc(provider: string | undefined, id: string | undefined, hash: string | undefined): string | null {
  const value = stegaClean(id) ?? ''

  if (stegaClean(provider) === 'vimeo') {
    const showcase = /^showcase\/(\d+)$/.exec(value)

    if (showcase) {
      return `https://vimeo.com/showcase/${showcase[1]}/embed`
    }

    if (!/^\d+$/.test(value)) {
      return null
    }

    const h = stegaClean(hash)

    return `https://player.vimeo.com/video/${value}${h && /^[0-9a-f]+$/.test(h) ? `?h=${h}` : ''}`
  }

  if (stegaClean(provider) === 'issuu') {
    if (/^[0-9a-f]{32}$/.test(value)) {
      return `https://e.issuu.com/embed.html?pubId=${value}`
    }

    const document = /^([\w.-]+)\/([\w.-]+)$/.exec(value)

    return document ? `https://e.issuu.com/embed.html?u=${document[1]}&d=${document[2]}` : null
  }

  return null
}

// Text links in a body (accent, accent-subtle underline 3px below, fade on hover).
const LINK_CLASS =
  'text-accent underline decoration-accent-subtle underline-offset-3 transition-opacity duration-180 ease-out hover:opacity-60'

// The look of each stored heading style; RichText `under` may render it at another level and keeps this look.
const HEADING_CLASS: Partial<Record<HeadingLevel, string>> = {
  h2: 'text-title-lg font-medium',
  h3: 'text-title-md font-medium text-balance',
  h4: 'text-base leading-title font-medium',
}

const blocks = {
  normal: ({ children }) => <p className="text-base leading-copy text-pretty">{children}</p>,
  h2: ({ children }) => <h2 className={HEADING_CLASS.h2}>{children}</h2>,
  h3: ({ children }) => <h3 className={HEADING_CLASS.h3}>{children}</h3>,
  h4: ({ children }) => <h4 className={HEADING_CLASS.h4}>{children}</h4>,
  blockquote: ({ children }) => (
    <blockquote className="m-0 border-l-2 border-border pl-4 text-base leading-copy text-grey">{children}</blockquote>
  ),
} satisfies PortableTextComponents['block']

// Screen-reader-only name of a table's sideways-scrolling region.
const TABLE_REGION_LABEL = 'Table'

type TableValue = {
  headerRows?: number | null
  rows?: { _key: string; cells?: { _key: string; value?: PortableTextBlock[] | null }[] | null }[] | null
}

/**
 * A Portable Text table: 14/19.6, the first `headerRows` rows as column headers over a rule, a rule between body rows.
 * Columns keep at least 128px, so a wide table scrolls sideways inside a focusable region instead of squeezing.
 */
function Table({ value }: { value: TableValue }) {
  const rows = (value.rows ?? []).filter((row) => (row.cells ?? []).length > 0)
  const headerCount = Math.min(Math.max(Math.trunc(value.headerRows ?? 0), 0), rows.length)

  if (rows.length === 0) {
    return null
  }

  const cells = (row: (typeof rows)[number], header: boolean) =>
    (row.cells ?? []).map((cell) => {
      const content = <PortableText value={cell.value ?? []} components={cellComponents} />

      return header ? (
        <th key={cell._key} scope="col" className="min-w-32 py-3 pr-6 align-bottom font-medium last:pr-0">
          {content}
        </th>
      ) : (
        <td key={cell._key} className="min-w-32 py-3 pr-6 align-top last:pr-0">
          {content}
        </td>
      )
    })

  return (
    <div data-flow="block" role="region" aria-label={TABLE_REGION_LABEL} tabIndex={0} className="min-w-0 overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm leading-copy text-foreground">
        {headerCount > 0 && (
          <thead>
            {rows.slice(0, headerCount).map((row) => (
              <tr key={row._key} className="border-b border-foreground">
                {cells(row, true)}
              </tr>
            ))}
          </thead>
        )}
        <tbody>
          {rows.slice(headerCount).map((row) => (
            <tr key={row._key} className="border-b border-border last:border-b-0">
              {cells(row, false)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const components: PortableTextComponents = {
  block: blocks,
  // A member type this renderer does not know (a removed block still stored, or a write that skipped Studio
  // validation) renders nothing rather than the library's hidden placeholder.
  unknownType: () => null,
  list: {
    bullet: ({ children }) => <ul className="flex list-disc flex-col gap-2 pl-6 text-base leading-copy">{children}</ul>,
    number: ({ children }) => <ol className="flex list-decimal flex-col gap-2 pl-6 text-base leading-copy">{children}</ol>,
  },
  marks: {
    // The default link mark renders any stored href, javascript: included. Unsafe hrefs render as plain text.
    link: ({ value, children }) => {
      const href = safeHref(value?.href)

      if (!href) {
        return <>{children}</>
      }

      return value?.openInNewTab === true ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
          {children}
        </a>
      ) : (
        <a href={href} className={LINK_CLASS}>
          {children}
        </a>
      )
    },
  },
  types: {
    // Full column width at the image's own aspect, nothing cropped.
    image: ({ value }) => {
      const image = toImage(value)

      return image ? (
        <Figure>
          <Media image={image} sizes={IMAGE_SIZES} natural />
        </Figure>
      ) : null
    },
    videoFile: ({ value }: { value: { url?: string | null; title?: string } }) => {
      const src = safeHref(value.url)

      return src ? (
        <video controls preload="metadata" src={src} aria-label={value.title} className="aspect-video w-full rounded-sm bg-dark" />
      ) : null
    },
    pullQuote: ({ value }: { value: { quote?: string; cite?: string } }) =>
      value.quote ? (
        <div data-flow="block">
          <PullQuote quote={value.quote} cite={value.cite} />
        </div>
      ) : null,
    // Renders nothing until the block has been generated.
    infographic: ({
      value,
    }: {
      value: {
        eyebrow?: string
        title?: string
        description?: string
        wide?: string
        narrow?: string
      }
    }) => (
      <GeneratedInfographic
        eyebrow={value.eyebrow}
        title={value.title}
        description={value.description}
        wide={value.wide}
        narrow={value.narrow}
      />
    ),
    table: Table,
    // The research report's gate marker: the page splits the body at it, so it draws nothing itself.
    reportGate: () => null,
  },
}

// A table cell holds plain paragraphs with links.
const cellComponents: PortableTextComponents = {
  block: { normal: ({ children }) => <p className="text-pretty">{children}</p> },
  marks: components.marks,
  unknownType: () => null,
}

type Embed = { provider?: string; id?: string; hash?: string; caption?: string }

/** The body components, with the Vimeo and Issuu players held until the reader allows functional cookies. */
function bodyComponents(embedCopy: EmbedConsentCopy): PortableTextComponents {
  return withEmbeds(components, embedCopy)
}

/** Adds the embedded players (Vimeo, Issuu) to a component set, held until the reader allows functional cookies. */
function withEmbeds(base: PortableTextComponents, embedCopy: EmbedConsentCopy): PortableTextComponents {
  return {
    ...base,
    types: {
      ...base.types,
      embed: ({ value }: { value: Embed }) => {
        const src = embedSrc(value.provider, value.id, value.hash)

        return src ? (
          <Figure caption={value.caption}>
            <ConsentEmbed
              src={src}
              title={value.caption || (stegaClean(value.provider) === 'issuu' ? 'Issuu publication' : 'Vimeo video')}
              copy={embedCopy}
              className="aspect-video w-full rounded-sm"
            />
          </Figure>
        ) : null
      },
    },
  }
}

/**
 * The article banner (728 × 90) in the text column, a block member of `.article-flow`.
 * Hidden where the column is narrower than 728 (`AD_SLOT_FITS`, inside an `@container`), and on the live
 * site when the brand has no unit for it.
 */
export function ArticleBanner({ unit }: { unit: AdUnitView | null }) {
  return (
    <div
      data-flow="block"
      role="complementary"
      aria-label="Advertisement, in article"
      className={unit ? AD_SLOT_FITS.leaderboard : AD_SLOT_UNSET}
    >
      <AdSlot size="leaderboard" unit={unit} label={adPositionLabel('article')} />
    </div>
  )
}

/**
 * A post's Portable Text body in the article column: the text before the banner, the article banner, then the text
 * after it. With no text after, the banner closes the body. Spacing between members comes from `.article-flow`.
 */
export function ArticleBody({
  value,
  after,
  banner,
  embedCopy,
}: {
  value: PortableTextProps['value'] | null | undefined
  after: PortableTextProps['value'] | null | undefined
  /** The brand's article banner unit; null hides the banner on the live site. */
  banner: AdUnitView | null
  /** Shown instead of an embedded player until the reader allows it. */
  embedCopy: EmbedConsentCopy
}) {
  const bodyMembers = bodyComponents(embedCopy)

  return (
    // A container for the article banner, which hides where the column is narrower than 728.
    <div className="article-flow @container min-w-0">
      {value && <PortableText value={value} components={bodyMembers} />}
      <ArticleBanner unit={banner} />
      {after && <PortableText value={after} components={bodyMembers} />}
    </div>
  )
}

// Outside an article an embed renders nothing: its player waits for consent copy, which the article page document holds.
const richTextComponents: PortableTextComponents = { ...components, types: { ...components.types, embed: () => null } }

// `sm`: paragraphs 14/20 (shared-shell speaker-card biography); the rest as the article body.
const smallRichTextComponents: PortableTextComponents = {
  ...richTextComponents,
  block: {
    ...blocks,
    normal: ({ children }) => <p className="text-sm leading-5 text-pretty">{children}</p>,
  },
}

// `lg`: paragraphs 20/28 (research Executive Summary lead); the rest as the article body.
const largeRichTextComponents: PortableTextComponents = {
  ...richTextComponents,
  block: {
    ...blocks,
    normal: ({ children }) => <p className="text-title-lg leading-7 text-pretty">{children}</p>,
  },
}

// `loose`: paragraphs 16/24 (shared-shell speaker-card biography dialog); the rest as the article body.
const looseRichTextComponents: PortableTextComponents = {
  ...richTextComponents,
  block: {
    ...blocks,
    normal: ({ children }) => <p className="text-base leading-6 text-pretty">{children}</p>,
  },
}

// `inherit`: paragraphs take the size, weight and wrapping of the container (a statement quote, PullQuote); the rest as
// the article body.
const inheritRichTextComponents: PortableTextComponents = {
  ...richTextComponents,
  block: {
    ...blocks,
    normal: ({ children }) => <p>{children}</p>,
  },
}

const SIZE_COMPONENTS = {
  base: richTextComponents,
  inherit: inheritRichTextComponents,
  sm: smallRichTextComponents,
  lg: largeRichTextComponents,
  loose: looseRichTextComponents,
}

type Definition = { _key: string; term?: string; text?: string }

type CookieRecord = {
  _key: string
  name?: string
  purpose?: string
  provider?: string
  service?: string
  serviceUrl?: string
  country?: string
  type?: string
  expires?: string
}

type CookieRecords = {
  nameLabel?: string
  purposeLabel?: string
  providerLabel?: string
  serviceLabel?: string
  serviceLinkLabel?: string
  countryLabel?: string
  typeLabel?: string
  expiresLabel?: string
  emptyValueLabel?: string
  records?: CookieRecord[]
}

/** A cookie's service: its name, then the link to its privacy policy (both optional). */
function cookieService(record: CookieRecord, linkLabel: string | undefined) {
  const href = safeHref(record.serviceUrl)

  return (
    <>
      {record.service}
      {record.service && href && linkLabel ? ' ' : null}
      {href && linkLabel ? (
        <a href={href} className={LINK_CLASS}>
          {linkLabel}
        </a>
      ) : null}
    </>
  )
}

/**
 * `legal` (privacy, terms and cookie pages, design wb-g-info): H2 26/32, H3 20/24, H4 16/20.8, H5 14/19.6; lists
 * 20px in with 8px between items; spacing from `.legal-flow`. H2 and H3 take their anchor id from `anchors` (by block
 * key, `headingAnchors()`), the table of contents' targets. Adds the legal members: an editor-placed divider, terms
 * definitions and cookie lists. No images, embeds or ads.
 */
function legalComponents(anchors: Record<string, string>): PortableTextComponents {
  return {
    block: {
      normal: blocks.normal,
      h2: ({ children, value }) => (
        <h2 id={value._key ? anchors[value._key] : undefined} data-toc-target="" className="text-title-xl font-medium text-balance">
          {children}
        </h2>
      ),
      h3: ({ children, value }) => (
        <h3 id={value._key ? anchors[value._key] : undefined} data-toc-target="" className="text-title-lg font-medium text-balance">
          {children}
        </h3>
      ),
      h4: ({ children }) => <h4 className="text-base leading-title font-medium">{children}</h4>,
      h5: ({ children }) => <h5 className="text-sm leading-copy font-medium">{children}</h5>,
    },
    list: {
      bullet: ({ children }) => <ul className="flex list-disc flex-col gap-2 pl-5 text-base leading-copy">{children}</ul>,
      number: ({ children }) => <ol className="flex list-decimal flex-col gap-2 pl-5 text-base leading-copy">{children}</ol>,
    },
    listItem: ({ children }) => <li className="pl-1">{children}</li>,
    marks: components.marks,
    types: {
      // The rule and the 40px under it; `.legal-flow` puts 48 above it and nothing between it and the next heading.
      divider: () => <hr data-flow="divider" className="border-border pb-10" />,
      definitions: ({ value }: { value: { rows?: Definition[] } }) => {
        const items = (value.rows ?? [])
          .filter((row) => row.term && row.text)
          .map((row) => ({ key: row._key, label: row.term ?? '', value: row.text ?? '' }))

        return items.length > 0 ? <DefinitionList variant="terms" items={items} /> : null
      },
      // Each cookie a record of seven labelled rows, 24px apart. An empty value keeps its row with the placeholder.
      cookieRecords: ({ value }: { value: CookieRecords }) => {
        const records = (value.records ?? []).filter((record) => record.name)
        // A value the cookie does not have: the CMS placeholder in grey, as the design.
        const orEmpty = (text: string | undefined) => text || <span className="text-grey">{value.emptyValueLabel}</span>

        return records.length > 0 ? (
          <div className="flex flex-col gap-6">
            {records.map((record) => (
              <DefinitionList
                key={record._key}
                variant="record"
                items={[
                  { key: 'name', label: value.nameLabel ?? '', value: <span className="font-medium">{record.name}</span> },
                  { key: 'purpose', label: value.purposeLabel ?? '', value: orEmpty(record.purpose) },
                  { key: 'provider', label: value.providerLabel ?? '', value: orEmpty(record.provider) },
                  { key: 'service', label: value.serviceLabel ?? '', value: record.service || record.serviceUrl ? cookieService(record, value.serviceLinkLabel) : orEmpty(undefined) },
                  { key: 'country', label: value.countryLabel ?? '', value: orEmpty(record.country) },
                  { key: 'type', label: value.typeLabel ?? '', value: orEmpty(record.type) },
                  { key: 'expires', label: value.expiresLabel ?? '', value: orEmpty(record.expires) },
                ]}
              />
            ))}
          </div>
        ) : null
      },
    },
  }
}

const levelOf = (level: HeadingLevel) => HEADING_LEVELS.indexOf(level) + 1

/**
 * The tag each heading style in `value` renders as when the text sits under a heading of level `under`: the styles
 * the text uses, in order, take the levels below `under` with no gap (under an h2, stored h2 / h4 render h3 / h4, a
 * lone stored h4 renders h3), down to h6 at most. Null when every style keeps its own tag.
 */
function headingTags(value: PortableTextProps['value'], under: HeadingLevel): Partial<Record<HeadingLevel, HeadingLevel>> | null {
  const members = (Array.isArray(value) ? value : [value]) as { _type?: string; style?: string }[]
  const used = HEADING_LEVELS.filter((level) =>
    members.some((member) => member?._type === 'block' && stegaClean(member.style) === level),
  )
  const tags: Partial<Record<HeadingLevel, HeadingLevel>> = {}
  let changed = false

  used.forEach((level, index) => {
    const tag = HEADING_LEVELS[Math.min(levelOf(under) + index, HEADING_LEVELS.length - 1)]

    tags[level] = tag
    changed ||= tag !== level
  })

  return changed ? tags : null
}

/**
 * `components` with each heading style rendered at its tag from `headingTags`, in the look of its stored style. A
 * stored h2–h4 keeps the 48px before it in `.article-flow` through `data-flow="heading"` whatever its tag.
 */
function withHeadingTags(
  base: PortableTextComponents,
  tags: Partial<Record<HeadingLevel, HeadingLevel>>,
): PortableTextComponents {
  const shifted: PortableTextComponents['block'] = {}

  for (const [style, Tag] of Object.entries(tags)) {
    if (!isHeadingLevel(style) || !Tag) {
      continue
    }

    const className = HEADING_CLASS[style]

    shifted[style] = ({ children }) => (
      <Tag data-flow={className ? 'heading' : undefined} className={className}>
        {children}
      </Tag>
    )
  }

  return { ...base, block: { ...(base.block as Record<string, unknown>), ...shifted } as PortableTextComponents['block'] }
}

/**
 * `components` with each stored h2 that has an id in `anchors` (by block key) carrying it as a target of the page's
 * section navigation (`data-section-anchor` lands it below the sticky nav).
 */
function withSectionAnchors(base: PortableTextComponents, anchors: Record<string, string>): PortableTextComponents {
  const h2: NonNullable<PortableTextComponents['block']> = {
    h2: ({ children, value }) => {
      const id = value._key ? anchors[value._key] : undefined

      return (
        <h2 id={id} data-section-anchor={id ? '' : undefined} className={HEADING_CLASS.h2}>
          {children}
        </h2>
      )
    },
  }

  return { ...base, block: { ...(base.block as Record<string, unknown>), ...h2 } as PortableTextComponents['block'] }
}

/** A Portable Text value for `RichText`. */
export type RichTextValue = PortableTextProps['value']

/**
 * A `richText` field outside an article (a shared record's introduction, a judge's biography): the body members
 * without the article banner. Spacing between members comes from `.article-flow`. Paragraphs take the text colour
 * of the container.
 */
export function RichText({
  value,
  size = 'base',
  spacing = 'default',
  variant = 'default',
  anchors,
  types,
  embedCopy,
  under,
  className,
}: {
  value: PortableTextProps['value']
  size?: keyof typeof SIZE_COMPONENTS
  /** Opt-in `tight`: 16px between every member (research Executive Summary, split-editorial-section). */
  spacing?: 'default' | 'tight'
  /** Opt-in `legal`: the legal page body (`legalComponents`, `.legal-flow`); `size` and `spacing` do not apply. */
  variant?: 'default' | 'legal'
  /** `legal`: H2 and H3 anchor ids by block key. Otherwise H2 ids by block key, section navigation targets. */
  anchors?: Record<string, string>
  /** Members added to or replacing the body members (a research report's charts). */
  types?: PortableTextComponents['types']
  /** Renders embedded players, with this text shown until the reader allows them; without it embeds are skipped. */
  embedCopy?: EmbedConsentCopy
  /**
   * The level of the heading this text sits under (a record section's h2): the text's headings render below it with
   * no skipped level, in their stored look. Without it they render as stored. Not for `legal`.
   */
  under?: HeadingLevel
  className?: string
}) {
  if (variant === 'legal') {
    return (
      <div className={cx('legal-flow min-w-0', className)}>
        <PortableText value={value} components={legalComponents(anchors ?? {})} />
      </div>
    )
  }

  const sized = embedCopy ? withEmbeds(SIZE_COMPONENTS[size], embedCopy) : SIZE_COMPONENTS[size]
  const members = types ? { ...sized, types: { ...sized.types, ...types } } : sized
  const anchored = anchors ? withSectionAnchors(members, anchors) : members
  const tags = under ? headingTags(value, under) : null

  return (
    <div className={cx('article-flow min-w-0', spacing === 'tight' && 'article-flow-tight', className)}>
      <PortableText value={value} components={tags ? withHeadingTags(anchored, tags) : anchored} />
    </div>
  )
}
