import { EnvelopeIcon } from '@sanity/icons/Envelope'
import { defineField, defineType } from 'sanity'

import { adminLabelField, headingField, headingText } from '../fields'
import { CONTACT_FORM_COPY_FIELDSETS, contactFormCopyFields } from './contact-form-copy'

/**
 * A light panel with a heading and a line of text beside the contact form (About). The form is the Contact form's:
 * the same fields, checks and sending to the client's Jotform form; only the panel and the after-sending look
 * differ.
 */
export const contactPanel = defineType({
  name: 'contactPanel',
  title: 'Contact form panel',
  type: 'object',
  icon: EnvelopeIcon,
  fieldsets: CONTACT_FORM_COPY_FIELDSETS,
  fields: [
    adminLabelField,
    headingField('heading', {
      title: 'Heading',
      defaultLevel: 'h2',
      initialText: 'Ask the ClearView team anything',
      required: true,
    }),
    defineField({
      name: 'text',
      title: 'Text',
      type: 'text',
      rows: 2,
      initialValue: 'Use the form to contact the ClearView team.',
      validation: (Rule) => Rule.required(),
    }),
    ...contactFormCopyFields({
      message: 'Thank you for your message',
      text: 'The ClearView team will reply by email.',
      returnLabel: 'Send another message',
    }),
  ],
  preview: {
    select: { adminLabel: 'adminLabel', heading: 'heading' },
    prepare({ adminLabel, heading }) {
      return { title: adminLabel || headingText(heading) || 'Contact form panel', subtitle: 'Contact form panel' }
    },
  },
})
