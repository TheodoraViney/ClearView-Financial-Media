import { ThListIcon } from '@sanity/icons/ThList'
import { defineArrayMember, defineField, defineType } from 'sanity'

type KeyTakeawaysValue = { facts?: unknown[] } | undefined

/** Key takeaways: labelled facts summarising the article, shown under the standfirst. Empty facts show nothing. */
export const keyTakeaways = defineType({
  name: 'keyTakeaways',
  title: 'Key takeaways',
  type: 'object',
  icon: ThListIcon,
  fields: [
    defineField({
      name: 'title',
      title: 'Title',
      type: 'string',
      initialValue: 'Key takeaways',
      validation: (Rule) =>
        Rule.custom((value, context) =>
          value?.trim() || !(context.parent as KeyTakeawaysValue)?.facts?.length ? true : 'Required',
        ),
    }),
    defineField({
      name: 'facts',
      title: 'Facts',
      type: 'array',
      of: [
        defineArrayMember({
          name: 'fact',
          title: 'Fact',
          type: 'object',
          fields: [
            defineField({
              name: 'label',
              title: 'Label',
              type: 'string',
              validation: (Rule) => Rule.required(),
            }),
            defineField({
              name: 'value',
              title: 'Value',
              type: 'text',
              rows: 2,
              validation: (Rule) => Rule.required(),
            }),
          ],
          preview: { select: { title: 'label', subtitle: 'value' } },
        }),
      ],
    }),
    defineField({
      name: 'source',
      title: 'Source',
      type: 'string',
    }),
  ],
})
