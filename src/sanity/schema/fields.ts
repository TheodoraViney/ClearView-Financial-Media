import {
  type ConditionalProperty,
  type FieldDefinition,
  type Path,
  type ReferenceFilterResolver,
  type SlugIsUniqueValidator,
  type SlugRule,
  type StringRule,
  type ValidationContext,
  defineArrayMember,
  defineField,
} from 'sanity'

import { HEADING_LEVELS, type HeadingLevel, isHeadingLevel } from '@/lib/headings'
import { ANCHOR_ID, LINK_HUBS, LINKABLE_TYPES, isAllowedLinkTarget } from '@/lib/links'
import { CONSENT_LINK_TOKEN } from '@/lib/subscribe'

/**
 * Alternative text for an image.
 *
 * Required only once an asset is actually attached, so an empty image field
 * never blocks a save. Validation reads `context.parent` (the image object
 * itself) rather than `context.document`, so the same field works at any
 * nesting depth: a top-level image, a gallery member, a repeater row.
 *
 * WCAG 2.1 AA is a launch acceptance condition, see README section 6.
 */
export const altField = defineField({
  name: 'alt',
  title: 'Alternative text',
  type: 'string',
  validation: (Rule) =>
    Rule.custom((alt, context) => {
      const parent = context.parent as { asset?: { _ref?: string } } | undefined

      if (parent?.asset?._ref && !alt) {
        return 'Alternative text is required once an image is uploaded'
      }

      return true
    }),
})

export { EVENT_COUNTRIES } from '@/lib/countries'
export { ANCHOR_ID } from '@/lib/links'

/**
 * A URL slug as the Generate button makes it: lowercase letters, digits, hyphens and underscores. The site matches a
 * slug exactly, so a slug typed by hand with a capital letter or a space gave a 404 on the address editors expected.
 */
export const urlSlugValidation = (Rule: SlugRule) =>
  Rule.required().custom((value) =>
    !value?.current || /^[a-z0-9_-]+$/.test(value.current)
      ? true
      : 'Use lowercase letters, digits and hyphens only, no spaces. Press Generate to make the slug from the title.',
  )

/** `HH:mm` clock time, kept apart from the date exactly as the source stores it. */
export const timeField = (name: string, title: string, group?: string) =>
  defineField({
    name,
    title,
    type: 'string',
    group,
    description: '24-hour clock, for example 14:00.',
    validation: (Rule) =>
      Rule.regex(/^([01]\d|2[0-3]):[0-5]\d$/, {
        name: 'time of day',
        invert: false,
      }),
  })

/** Document types published at /events/{slug}: one slug space, so a slug is unique across both. */
const EVENT_PAGE_TYPES = ['awardsProgramme', 'conferenceEvent']

/**
 * Slug check for the /events/{slug} records. Sanity's default check is per type, but an awards edition and a
 * conference event share the URL space, so a slug taken by either type is taken. The document's own draft and
 * published versions do not count.
 */
export const isUniqueEventSlug: SlugIsUniqueValidator = async (slug, context) => {
  const { document, getClient } = context
  const id = document?._id.replace(/^drafts\./, '')

  if (!id) {
    return true
  }

  const client = getClient({ apiVersion: '2026-09-01' })
  const params = { slug, types: EVENT_PAGE_TYPES, draft: `drafts.${id}`, published: id }
  const query = `!defined(*[_type in $types && slug.current == $slug && !(_id in [$draft, $published])][0]._id)`

  return client.fetch(query, params)
}

/** WordPress post id the document was migrated from. Idempotency handle for the loader. */
export const legacyWpIdField = defineField({
  name: 'legacyWpId',
  title: 'Legacy WordPress ID',
  type: 'number',
  readOnly: true,
})

/**
 * Image with hotspot and the alt-text rule above.
 *
 * `required` makes the asset itself mandatory; alt text is always required
 * once an asset is attached. `fields` adds fields after the alt text, such as
 * a credit line; they sit in one row with it.
 */
export const imageField = (
  name: string,
  options: {
    title?: string
    description?: string
    group?: string
    required?: boolean
    fields?: FieldDefinition[]
  } = {},
) =>
  defineField({
    name,
    title: options.title ?? 'Image',
    type: 'image',
    description: options.description,
    group: options.group,
    options: { hotspot: true },
    ...(options.fields?.length
      ? {
          fieldsets: [{ name: 'details', title: 'Details', options: { columns: 2 } }],
          fields: [altField, ...options.fields].map((field) => ({ ...field, fieldset: 'details' })),
        }
      : { fields: [altField] }),
    validation: options.required ? (Rule) => Rule.required() : undefined,
  })

/**
 * One cell of a key-findings-group: a large figure and what it measures, read by `ui/KeyFindings`. The research report's
 * Key findings add an optional note under the text (`withNote`); a company's At a glance figures have none.
 */
export const keyFindingMember = (options: { withNote?: boolean } = {}) =>
  defineArrayMember({
    type: 'object',
    name: 'keyFinding',
    title: 'Finding',
    fields: [
      defineField({
        name: 'value',
        title: 'Figure',
        type: 'string',
        description: 'For example 72% or 5.3 / 7.',
        validation: (Rule) => Rule.required(),
      }),
      defineField({
        name: 'text',
        title: 'Text',
        type: 'string',
        validation: (Rule) => Rule.required(),
      }),
      ...(options.withNote
        ? [
            defineField({
              name: 'note',
              title: 'Note',
              type: 'string',
            }),
          ]
        : []),
    ],
    preview: {
      select: { title: 'value', subtitle: 'text' },
    },
  })

/**
 * A labelled link row (ui/LinkRow): the visible text plus where it goes, any routable document or an allowlisted
 * address (linkField). Used by lists of links typed on a record, such as a company's sponsor interviews.
 */
export const linkRowMember = (options: { title: string; labelDescription?: string }) =>
  defineArrayMember({
    type: 'object',
    name: 'linkRow',
    title: options.title,
    fields: [
      defineField({
        name: 'label',
        title: 'Label',
        type: 'string',
        description: options.labelDescription,
        validation: (Rule) => Rule.required(),
      }),
      linkField({ required: true, withLabel: false }),
    ],
    preview: {
      select: { title: 'label', kind: 'link.kind', external: 'link.external', internalTitle: 'link.internal.title' },
      prepare({ title, kind, external, internalTitle }) {
        const target = kind === 'external' ? external : kind === 'internal' ? internalTitle : undefined

        return { title: title || 'Untitled link', subtitle: target ? `→ ${target}` : undefined }
      },
    },
  })

/**
 * A consent text with the Privacy Policy link token: required, and `{link}` exactly once, where the link goes. The
 * subscribe pop-up and the Contact form share it, with a `privacyLinkLabel` text and a `privacyLink` link beside it.
 */
export const consentTextValidation = (Rule: StringRule) =>
  Rule.required().custom((value: string | undefined) =>
    !value || value.split(CONSENT_LINK_TOKEN).length === 2
      ? true
      : `Use ${CONSENT_LINK_TOKEN} exactly once, where the Privacy Policy link goes`,
  )

/**
 * Editor-facing name for a block, shown in Studio previews to tell similar
 * blocks apart, for example "Banner position 1". Never rendered on the site
 * and never projected by the page queries.
 */
export const adminLabelField = defineField({
  name: 'adminLabel',
  title: 'Label (CMS only)',
  type: 'string',
})

const ANCHOR_HREF = new RegExp(`^#${ANCHOR_ID.source.slice(1)}`)

type LinkKind = 'internal' | 'external' | 'hub'

type LinkValue = { kind?: LinkKind; internal?: { _ref?: string }; external?: string; hub?: string; label?: string }

/** What `requiredWhen` gets: the document and the path of the link object itself. */
export type LinkRequiredContext = { document: ValidationContext['document']; path: Path }

/**
 * A link to a document in the dataset, to an allowlisted address, or to the ClearView listing of all awards, events or research.
 *
 * `internal` references a routable document and resolves to a path at render
 * time, so a renamed slug never leaves a stale href behind. `external` accepts
 * http(s), mailto, tel and site-relative paths only, the same rule the runtime
 * guard in `src/lib/links.ts` applies, because API writes skip this
 * validation. `hub` ("All awards, events or research") picks Awards, Events or Research, the
 * ClearView listings in `LINK_HUBS`, resolved per host: relative on ClearView,
 * absolute to the ClearView origin of the current environment elsewhere.
 *
 * `required` makes the link and its target mandatory always; `requiredWhen`
 * does the same only while it returns true, for a link whose need depends on
 * another field, e.g. the block's source.
 *
 * An optional link left half-filled is an error ("… or clear the link"), but
 * only once the editor has acted on it: a label typed, or the type switched to
 * Web address or a listing page (All awards, events or research). A new block gets `{ kind: 'internal' }` from the nested initial
 * values without anyone touching the link, and that alone must not block
 * publishing.
 */
export const linkField = (
  options: {
    name?: string
    title?: string
    description?: string
    group?: string
    required?: boolean
    /** Required, object and target, only while this returns true. Ignored when `required` is set. */
    requiredWhen?: (context: LinkRequiredContext) => boolean
    withLabel?: boolean
    /** The label has no default in this block, so the editor must type one (with `requiredWhen`: only while it holds). */
    labelRequired?: boolean
    /** Web address may also be an anchor on the same page, `#id`, e.g. a button that scrolls to a form block. */
    allowAnchor?: boolean
    /** The document types the link may point at; every routable type (`LINKABLE_TYPES`) when left out. */
    documentTypes?: readonly string[]
    /** Narrows the document search, e.g. to the pages of the brand the link belongs to. */
    filter?: ReferenceFilterResolver
    hidden?: ConditionalProperty
  } = {},
) => {
  const {
    name = 'link',
    title = 'Link',
    description,
    group,
    required = false,
    requiredWhen,
    withLabel = true,
    labelRequired = false,
    allowAnchor = false,
    documentTypes = LINKABLE_TYPES,
    filter,
    hidden,
  } = options
  const kindOf = (parent: unknown): LinkKind | undefined => (parent as LinkValue | undefined)?.kind

  // `path` is the link object's own path; a target sub-field passes its parent's.
  const isRequired = (document: ValidationContext['document'], path: Path | undefined) =>
    required || Boolean(requiredWhen && path && requiredWhen({ document, path }))
  const subFieldRequired = ({ document, path }: ValidationContext) => isRequired(document, path?.slice(0, -1))
  const hasLabel = (parent: unknown) => Boolean((parent as LinkValue | undefined)?.label?.trim())

  return defineField({
    name,
    title,
    type: 'object',
    description,
    group,
    hidden,
    options: { collapsible: false },
    validation: required
      ? (Rule) => Rule.required()
      : requiredWhen
        ? (Rule) =>
            Rule.custom((value, context) => (value || !isRequired(context.document, context.path) ? true : 'Required'))
        : undefined,
    fields: [
      defineField({
        name: 'kind',
        title: 'Link type',
        type: 'string',
        options: {
          list: [
            { title: 'Page or document', value: 'internal' },
            { title: 'Web address', value: 'external' },
            { title: 'All awards, events or research', value: 'hub' },
          ],
          layout: 'radio',
          direction: 'horizontal',
        },
        initialValue: 'internal',
        validation: (Rule) => Rule.required(),
      }),
      defineField({
        name: 'internal',
        title: 'Document',
        type: 'reference',
        to: documentTypes.map((type) => ({ type })),
        options: filter ? { filter, disableNew: true } : undefined,
        hidden: ({ parent }) => kindOf(parent) !== 'internal',
        validation: (Rule) =>
          Rule.custom((value, context) => {
            if (kindOf(context.parent) !== 'internal' || value?._ref) {
              return true
            }

            if (subFieldRequired(context)) {
              return 'Choose a document to link to'
            }

            // Internal is the initial value, so only a typed label shows the editor started this link.
            return hasLabel(context.parent) ? 'Choose a document or clear the link' : true
          }),
      }),
      defineField({
        name: 'external',
        title: 'Address',
        type: 'string',
        description: allowAnchor
          ? 'https://…, mailto:…, tel:…, a path on this site starting with /, or #id for a section on this page'
          : 'https://…, mailto:…, tel:… or a path on this site starting with /',
        hidden: ({ parent }) => kindOf(parent) !== 'external',
        validation: (Rule) =>
          Rule.custom((value, context) => {
            if (kindOf(context.parent) !== 'external') {
              return true
            }

            if (!value?.trim()) {
              // Web address is never the initial value: the editor chose it.
              return subFieldRequired(context) ? 'Enter an address' : 'Enter a URL or clear the link'
            }

            if (allowAnchor && value.trim().startsWith('#')) {
              return ANCHOR_HREF.test(value.trim())
                ? true
                : 'An anchor is # followed by the section id: lowercase letters, digits and hyphens, e.g. #enquiry'
            }

            return isAllowedLinkTarget(value.trim())
              ? true
              : allowAnchor
                ? 'Use https://, http://, mailto:, tel:, a path starting with a single / or #id'
                : 'Use https://, http://, mailto:, tel: or a path starting with a single /'
          }),
      }),
      defineField({
        name: 'hub',
        title: 'Page',
        type: 'string',
        options: {
          list: LINK_HUBS.map(({ value, title }) => ({ value, title })),
          layout: 'radio',
          direction: 'horizontal',
        },
        hidden: ({ parent }) => kindOf(parent) !== 'hub',
        validation: (Rule) =>
          Rule.custom((value, context) => {
            if (kindOf(context.parent) !== 'hub' || value) {
              return true
            }

            // The listing kind is never the initial value: the editor chose it.
            return subFieldRequired(context) ? 'Choose awards, events or research' : 'Choose awards, events or research, or clear the link'
          }),
      }),
      ...(withLabel
        ? [
            defineField({
              name: 'label',
              title: 'Label',
              type: 'string',
              description: labelRequired ? undefined : 'Empty: the default text.',
              validation: labelRequired
                ? requiredWhen && !required
                  ? (Rule) =>
                      Rule.custom((value: string | undefined, context) =>
                        value?.trim() || !subFieldRequired(context) ? true : 'Required',
                      )
                  : (Rule) => Rule.required()
                : undefined,
            }),
          ]
        : []),
    ],
  })
}

type HeadingBlockValue = {
  _type?: string
  style?: string
  children?: { text?: string }[]
}

/** Plain text of a heading field's first block, for Studio previews. */
export function headingText(value: unknown): string | undefined {
  if (!Array.isArray(value)) {
    return undefined
  }

  const block = value[0] as HeadingBlockValue | undefined
  const text = (block?.children ?? []).map((child) => child.text ?? '').join('').trim()

  return text || undefined
}

/**
 * A section heading typed into a block: Portable Text limited to one block
 * with a heading style, so the editor picks the HTML level and the component
 * sets the size. No marks, links, lists or inline objects. Document titles
 * stay plain strings and do not use this.
 *
 * Sanity always adds "Normal" to a custom style list and makes the first
 * style the editor default, so a new heading would start as Normal. The
 * field's initial value is therefore one empty block in `defaultLevel`, and
 * validation rejects any other style, for example text pasted as Normal.
 */
export const headingField = (
  name = 'heading',
  options: {
    title?: string
    defaultLevel: HeadingLevel
    /** The heading text a new block starts with, e.g. the design copy. Empty when not set. */
    initialText?: string
    required?: boolean
    /** Required only while this returns true, e.g. on some documents of a type. Ignored when `required` is set. */
    requiredWhen?: (context: ValidationContext) => boolean
    description?: string
    group?: string
  },
) => {
  const { title = 'Heading', defaultLevel, initialText = '', required = false, requiredWhen, group } = options
  const description =
    options.description ?? 'The style menu sets the heading level, not its size.'

  return defineField({
    name,
    title,
    type: 'array',
    description,
    group,
    of: [
      defineArrayMember({
        type: 'block',
        styles: HEADING_LEVELS.map((level) => ({ title: `Heading ${level.slice(1)}`, value: level })),
        lists: [],
        marks: { decorators: [], annotations: [] },
        of: [],
        // Enter and multi-line paste stay in the one block.
        options: { oneLine: true },
      }),
    ],
    initialValue: [
      {
        _type: 'block',
        style: defaultLevel,
        markDefs: [],
        children: [{ _type: 'span', _key: 'span', text: initialText, marks: [] }],
      },
    ],
    validation: (Rule) =>
      Rule.custom((value: unknown, context) => {
        const blocks = (Array.isArray(value) ? value : []) as HeadingBlockValue[]
        const filled = blocks.filter((block) =>
          (block.children ?? []).some((child) => (child.text ?? '').trim() !== ''),
        )

        if (filled.length === 0) {
          return required || requiredWhen?.(context) ? 'Enter a heading' : true
        }

        if (blocks.length > 1) {
          return 'Keep the heading to a single paragraph'
        }

        if (!isHeadingLevel(blocks[0].style)) {
          return 'Choose a heading level (Heading 1 to Heading 6) in the style menu'
        }

        return true
      }),
  })
}

type BrevoFieldOptions = {
  title?: string
  description?: string
  group?: string
  hidden?: ConditionalProperty
  readOnly?: ConditionalProperty
  required?: boolean
  /** Required only while this returns true, e.g. on some documents of a type. Ignored when `required` is set. */
  requiredWhen?: (context: ValidationContext) => boolean
}

type BrevoValue = { id?: unknown; name?: unknown } | undefined

/** A field picked from the live Brevo account; see src/sanity/schema/objects/brevo.ts. */
const brevoField =
  (
    type: 'brevoList' | 'brevoSegment' | 'brevoTemplate' | 'brevoSender' | 'brevoAttribute',
    defaultTitle: string,
    noun: string,
  ) =>
  (name: string, options: BrevoFieldOptions = {}) => {
    const { required = false, requiredWhen } = options
    // The picker always writes the key (the id, or the name for an attribute); an object without it is a leftover of
    // a cleared or half-written value.
    const chosen = (value: BrevoValue) =>
      type === 'brevoAttribute' ? typeof value?.name === 'string' && value.name !== '' : typeof value?.id === 'number'
    const message = `Choose ${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`

    return defineField({
      name,
      title: options.title ?? defaultTitle,
      type,
      description: options.description,
      group: options.group,
      hidden: options.hidden,
      readOnly: options.readOnly,
      validation: required
        ? (Rule) => Rule.required().custom((value: BrevoValue) => (chosen(value) ? true : message))
        : requiredWhen
          ? (Rule) =>
              Rule.custom((value: BrevoValue, context) => (chosen(value) || !requiredWhen(context) ? true : message))
          : undefined,
    })
  }

/** One Brevo contact list, e.g. the list a signup form adds contacts to. */
export const brevoListField = brevoField('brevoList', 'Brevo list', 'list')

/** One Brevo segment, e.g. the newsletter readers of one publication. */
export const brevoSegmentField = brevoField('brevoSegment', 'Brevo segment', 'segment')

/** One active Brevo template tagged `optin`, the double opt-in confirmation email. */
export const brevoTemplateField = brevoField('brevoTemplate', 'Confirmation template', 'template')

/** One active Brevo sender. */
export const brevoSenderField = brevoField('brevoSender', 'Sender', 'sender')

/** One yes/no Brevo contact attribute, e.g. WB_NEWSLETTER. */
export const brevoAttributeField = brevoField('brevoAttribute', 'Brevo attribute', 'attribute')
