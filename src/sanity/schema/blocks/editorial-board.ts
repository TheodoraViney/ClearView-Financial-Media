import { UsersIcon } from '@sanity/icons/Users'
import { defineField, defineType } from 'sanity'

import { adminLabelField } from '../fields'
import { paragraphsBlock } from '../objects/rich-text'

/**
 * The Editorial Board page: breadcrumb, H1, an optional introduction, then the people of the Editorial Board document
 * (Companies → Editorial Board) by region. The block owns the page's H1; the people are edited in that one document for
 * every brand.
 */
export const editorialBoardBlock = defineType({
  name: 'editorialBoardBlock',
  title: 'Editorial Board',
  type: 'object',
  icon: UsersIcon,
  fieldsets: [{ name: 'breadcrumb', title: 'Breadcrumb', options: { columns: 2 } }],
  fields: [
    adminLabelField,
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
      initialValue: 'Editorial Board',
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'title',
      title: 'Title',
      type: 'string',
      description: "The page's H1.",
      initialValue: 'Global Editorial Board',
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'intro',
      title: 'Introduction',
      type: 'array',
      of: [paragraphsBlock],
    }),
  ],
  preview: {
    select: { adminLabel: 'adminLabel', title: 'title' },
    prepare({ adminLabel, title }) {
      return { title: adminLabel || title || 'Editorial Board', subtitle: 'Editorial Board' }
    },
  },
})
