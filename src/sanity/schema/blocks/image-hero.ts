import { ImageIcon } from '@sanity/icons/Image'
import { defineField, defineType, getValueAtPath } from 'sanity'

import { adminLabelField, headingField, headingText, imageField, linkField } from '../fields'
import { ENQUIRY_FORM_DEFAULT_ANCHOR } from './enquiry-form'

/**
 * The head of a page: breadcrumb (Home / this page), the H1 and a standfirst beside a large image. The Landing look
 * (Sponsorship) adds an eyebrow and one button, which usually scrolls to a form block on the same page (`#id`); the
 * Intro look (About) has neither.
 */

// Blocks stored before the switch have no value and keep the Landing look.
const isIntro = (block: unknown) => (block as { layout?: unknown } | undefined)?.layout === 'intro'

export const imageHero = defineType({
  name: 'imageHero',
  title: 'Hero with image',
  type: 'object',
  icon: ImageIcon,
  fieldsets: [{ name: 'breadcrumb', title: 'Breadcrumb', options: { columns: 2 } }],
  fields: [
    adminLabelField,
    defineField({
      name: 'layout',
      title: 'Look',
      type: 'string',
      options: {
        list: [
          { title: 'Landing: eyebrow and button', value: 'landing' },
          { title: 'Intro: heading and standfirst', value: 'intro' },
        ],
        layout: 'radio',
        direction: 'horizontal',
      },
      initialValue: 'landing',
    }),
    defineField({
      name: 'breadcrumbHomeLabel',
      title: 'Home label',
      type: 'string',
      fieldset: 'breadcrumb',
      initialValue: 'Home',
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'breadcrumbLabel',
      title: 'This page label',
      type: 'string',
      fieldset: 'breadcrumb',
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'eyebrow',
      title: 'Eyebrow',
      type: 'string',
      hidden: ({ parent }) => isIntro(parent),
      validation: (Rule) =>
        Rule.custom((value, context) => (value?.trim() || isIntro(context.parent) ? true : 'Required')),
    }),
    headingField('heading', { title: 'Heading', defaultLevel: 'h1', required: true }),
    defineField({
      name: 'standfirst',
      title: 'Standfirst',
      type: 'text',
      rows: 2,
      validation: (Rule) => [
        Rule.required(),
        Rule.max(200).warning('Longer than 200 characters; the text will push the button down'),
      ],
    }),
    {
      ...linkField({
        name: 'button',
        title: 'Button',
        description: `To scroll to the enquiry form, choose Web address and enter #${ENQUIRY_FORM_DEFAULT_ANCHOR}.`,
        // The path is the button's own: one level below the block.
        requiredWhen: ({ document, path }) => !isIntro(getValueAtPath(document, path.slice(0, -1))),
        labelRequired: true,
        allowAnchor: true,
        hidden: ({ parent }) => isIntro(parent),
      }),
      // Starts pointing at the enquiry form's default anchor; the label is the editor's.
      initialValue: { kind: 'external', external: `#${ENQUIRY_FORM_DEFAULT_ANCHOR}` },
    },
    imageField('image', { required: true }),
  ],
  preview: {
    select: { adminLabel: 'adminLabel', heading: 'heading', media: 'image' },
    prepare({ adminLabel, heading, media }) {
      return { title: adminLabel || headingText(heading) || 'Hero with image', subtitle: 'Hero with image', media }
    },
  },
})
