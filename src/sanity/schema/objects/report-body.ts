import { LockIcon } from '@sanity/icons/Lock'
import { ThListIcon } from '@sanity/icons/ThList'
import { type PortableTextPluginsProps, defineArrayMember, defineField, defineType } from 'sanity'

import { paragraphsBlock, richTextBlock, richTextEmbed, richTextImage, richTextVideoFile } from './rich-text'

/**
 * The gate's place in the report body: readers fill the form to read what follows. A marker, with nothing to edit.
 * Sanity needs at least one field on an object type, so `marker` is a hidden field that is never written.
 */
export const reportGate = defineType({
  name: 'reportGate',
  title: 'Gate',
  type: 'object',
  icon: LockIcon,
  fields: [defineField({ name: 'marker', title: 'Marker', type: 'boolean', hidden: true, readOnly: true })],
  preview: {
    prepare: () => ({
      title: 'Gate: readers fill the form to read below this line',
      subtitle: 'Works only while "Ask for details before the report" is on, under the Report.',
      media: LockIcon,
    }),
  },
})

/**
 * A table in the report body, in the shape Studio's native table editing expects (`table` > `rows` > `row` > `cells` >
 * `cell` > `value`). `headerRows` must be declared, or the header row toggle is dropped from the document. Cells hold
 * paragraphs with bold, italic and links.
 */
export const table = defineType({
  name: 'table',
  title: 'Table',
  type: 'object',
  icon: ThListIcon,
  fields: [
    defineField({ name: 'headerRows', title: 'Header rows', type: 'number' }),
    defineField({
      name: 'rows',
      title: 'Rows',
      type: 'array',
      of: [
        defineArrayMember({
          type: 'object',
          name: 'row',
          title: 'Row',
          fields: [
            defineField({
              name: 'cells',
              title: 'Cells',
              type: 'array',
              of: [
                defineArrayMember({
                  type: 'object',
                  name: 'cell',
                  title: 'Cell',
                  fields: [defineField({ name: 'value', title: 'Text', type: 'array', of: [paragraphsBlock] })],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  ],
  preview: {
    select: { rows: 'rows' },
    prepare: ({ rows }) => {
      const count = Array.isArray(rows) ? rows.length : 0

      return { title: 'Table', subtitle: `${count} ${count === 1 ? 'row' : 'rows'}`, media: ThListIcon }
    },
  },
})

function TablePlugins(props: PortableTextPluginsProps) {
  return props.renderDefault({ ...props, plugins: { ...props.plugins, table: { enabled: true } } })
}

/**
 * A research report's body: every `richText` member, so bodies written as `richText` stay valid, plus charts, tables
 * and the gate marker. Table editing is switched on for this type only.
 */
export const reportBody = defineType({
  name: 'reportBody',
  title: 'Report body',
  type: 'array',
  of: [
    richTextBlock,
    richTextImage,
    richTextVideoFile,
    richTextEmbed,
    defineArrayMember({ type: 'chart' }),
    defineArrayMember({ type: 'table' }),
    defineArrayMember({ type: 'reportGate' }),
  ],
  components: { portableText: { plugins: TablePlugins } },
  validation: (Rule) =>
    Rule.custom((blocks: { _type?: string }[] | undefined) =>
      (blocks ?? []).filter((block) => block._type === 'reportGate').length > 1
        ? 'Use one gate: readers unlock everything below the first one.'
        : true,
    ),
})
