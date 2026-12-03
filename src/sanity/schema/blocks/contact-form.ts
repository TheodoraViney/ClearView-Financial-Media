import { EnvelopeIcon } from '@sanity/icons/Envelope'
import { defineField, defineType } from 'sanity'

import { adminLabelField, headingField, headingText, imageField } from '../fields'
import { CONTACT_FORM_COPY_FIELDSETS, contactFormCopyFields } from './contact-form-copy'

/**
 * The Contact page (design wb-g-contact v1.3): breadcrumb (Home / this page), the H1, a standfirst and the contact
 * form beside an image; after sending, a message and a button back to the form. The block owns the page's H1, so
 * the page template prints no title of its own. The fields are fixed in code (`CONTACT_FORM_FIELDS`); every visible
 * string is here. Submissions go to the client's Jotform form, chosen in code, and its notification recipients in
 * Jotform get an email.
 */
export const contactForm = defineType({
  name: 'contactForm',
  title: 'Contact form',
  type: 'object',
  icon: EnvelopeIcon,
  fieldsets: [
    { name: 'breadcrumb', title: 'Breadcrumb', options: { columns: 2 } },
    ...CONTACT_FORM_COPY_FIELDSETS,
  ],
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
      validation: (Rule) => Rule.required(),
    }),
    headingField('heading', { title: 'Heading', defaultLevel: 'h1', required: true }),
    defineField({
      name: 'standfirst',
      title: 'Standfirst',
      type: 'text',
      rows: 2,
      validation: (Rule) => [
        Rule.required(),
        Rule.max(200).warning('Longer than 200 characters; the form will move down'),
      ],
    }),
    imageField('image', { required: true }),
    ...contactFormCopyFields({ message: 'Thank you. We have received your message.', returnLabel: 'Return to the form' }),
  ],
  preview: {
    select: { adminLabel: 'adminLabel', heading: 'heading', media: 'image' },
    prepare({ adminLabel, heading, media }) {
      return { title: adminLabel || headingText(heading) || 'Contact form', subtitle: 'Contact form', media }
    },
  },
})
