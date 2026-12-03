import { SplitVerticalIcon } from '@sanity/icons/SplitVertical'
import { defineField, defineType } from 'sanity'

import { adminLabelField, headingField, headingText, imageField } from '../fields'
import { paragraphsField } from '../objects/rich-text'

/**
 * Two columns under one rule: on the left a photo, a heading, text and one accent line; on the right the publications'
 * logos on a grey panel, a heading, text and a short quote. The logos come from the editorial brands' Brand settings,
 * so they are not chosen here.
 */
export const recordNetwork = defineType({
  name: 'recordNetwork',
  title: 'Record and publications',
  type: 'object',
  icon: SplitVerticalIcon,
  fieldsets: [
    { name: 'record', title: 'Left column' },
    { name: 'network', title: 'Right column' },
  ],
  fields: [
    adminLabelField,
    { ...imageField('recordImage', { required: true }), fieldset: 'record' },
    {
      ...headingField('recordHeading', {
        title: 'Heading',
        defaultLevel: 'h2',
        initialText: 'A record of the industry',
        required: true,
      }),
      fieldset: 'record',
    },
    {
      ...paragraphsField({
        name: 'recordText',
        title: 'Text',
        initialText:
          "ClearView runs regular research and industry events, including Breakfast Briefings, Summits and awards programmes. The group's archive reaches back to 2001.",
      }),
      fieldset: 'record',
    },
    defineField({
      name: 'statement',
      title: 'Accent line',
      type: 'text',
      rows: 2,
      fieldset: 'record',
      initialValue: 'Explore an archive of around 200,000 articles and news stories.',
      validation: (Rule) => [
        Rule.required(),
        Rule.max(120).warning('Longer than 120 characters; the line will wrap onto more lines'),
      ],
    }),
    {
      ...headingField('networkHeading', {
        title: 'Heading',
        defaultLevel: 'h2',
        initialText: 'Broader network, skilled team',
        required: true,
      }),
      fieldset: 'network',
    },
    {
      ...paragraphsField({
        name: 'networkText',
        title: 'Text',
        description: "The publications' logos above the heading come from Brand settings.",
        initialText:
          'WealthBriefing, WealthBriefingAsia and Family Wealth Report connect wealth professionals with news, research, awards and events. Editor Tom Burroughes leads coverage; Publisher Stephen Harris has 30+ years’ City experience.',
      }),
      fieldset: 'network',
    },
    {
      ...paragraphsField({
        name: 'quote',
        title: 'Quote',
        description: 'Without quotation marks.',
        initialText: 'ClearView describes its mission as bringing the global wealth management industry together.',
      }),
      fieldset: 'network',
    },
    defineField({
      name: 'quoteCaption',
      title: 'Quote caption',
      type: 'string',
      fieldset: 'network',
      initialValue: 'ClearView Financial Media',
      validation: (Rule) => Rule.required(),
    }),
  ],
  preview: {
    select: { adminLabel: 'adminLabel', recordHeading: 'recordHeading', networkHeading: 'networkHeading', media: 'recordImage' },
    prepare({ adminLabel, recordHeading, networkHeading, media }) {
      const headings = [headingText(recordHeading), headingText(networkHeading)].filter(Boolean).join(' · ')

      return { title: adminLabel || headings || 'Record and publications', subtitle: 'Record and publications', media }
    },
  },
})
