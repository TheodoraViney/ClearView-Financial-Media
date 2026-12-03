import { defineField, type FieldDefinition } from 'sanity'

import { CONTACT_FORM_FIELDS } from '@/lib/enquiry-form'
import { CONSENT_LINK_TOKEN } from '@/lib/subscribe'

import { consentTextValidation, linkField } from '../fields'

/** A required one-line text with a generic initial value (form copy, not page copy). */
const copy = (name: string, title: string, initialValue: string, fieldset: string) =>
  defineField({
    name,
    title,
    type: 'string',
    fieldset,
    initialValue,
    validation: (Rule) => Rule.required(),
  })

/** The fieldsets the contact form's copy fields go in, after a block's own fieldsets. */
export const CONTACT_FORM_COPY_FIELDSETS = [
  { name: 'labels', title: 'Field labels', options: { collapsible: true, collapsed: true, columns: 2 } },
  { name: 'consent', title: 'Consent', options: { collapsible: true, collapsed: true } },
  { name: 'messages', title: 'Error messages', options: { collapsible: true, collapsed: true, columns: 2 } },
  { name: 'success', title: 'After sending', options: { collapsible: true, collapsed: true } },
]

/**
 * The contact form's copy, shared by the Contact form and the Contact form panel: field labels, the optional marker,
 * consent, Send, the error messages and what shows after sending. The fields themselves are fixed in code
 * (`CONTACT_FORM_FIELDS`). `success` sets the after-sending copy: the message, an optional line under it (the panel
 * only) and the button back to the form.
 */
export const contactFormCopyFields = (success: {
  message: string
  text?: string
  returnLabel: string
}): FieldDefinition[] => [
  ...CONTACT_FORM_FIELDS.map(({ labelField, label }) => copy(labelField, label, label, 'labels')),
  {
    ...copy('optionalMarker', 'Optional marker', 'Optional', 'labels'),
    description: 'Shown beside the label of every optional field.',
  },
  defineField({
    name: 'consentText',
    title: 'Consent text',
    type: 'string',
    description: `${CONSENT_LINK_TOKEN} becomes the Privacy Policy link.`,
    fieldset: 'consent',
    initialValue: `I have read and agree to the ${CONSENT_LINK_TOKEN}.`,
    validation: consentTextValidation,
  }),
  copy('privacyLinkLabel', 'Privacy link text', 'Privacy Policy', 'consent'),
  {
    ...linkField({
      name: 'privacyLink',
      title: 'Privacy link',
      required: true,
      withLabel: false,
    }),
    fieldset: 'consent',
  },
  copy('submitLabel', 'Submit button', 'Send', 'labels'),
  copy('firstNameError', 'First name missing', 'Enter your first name.', 'messages'),
  copy('lastNameError', 'Last name missing', 'Enter your last name.', 'messages'),
  copy('jobTitleError', 'Job title missing', 'Enter your job title.', 'messages'),
  copy('companyError', 'Company missing', 'Enter your company.', 'messages'),
  copy('emailMissingError', 'Email missing', 'Enter your email address.', 'messages'),
  copy('emailInvalidError', 'Email not valid', 'Enter an email address in the format name@example.com.', 'messages'),
  copy('messageError', 'Message missing', 'Enter your message.', 'messages'),
  copy('consentError', 'Consent missing', 'Please agree to the Privacy Policy to continue.', 'messages'),
  copy('sendErrorMessage', 'Sending failed', "Something went wrong and your message wasn't sent. Please try again.", 'messages'),
  defineField({
    name: 'successMessage',
    title: 'Success message',
    type: 'text',
    rows: 2,
    fieldset: 'success',
    initialValue: success.message,
    validation: (Rule) => Rule.required(),
  }),
  ...(success.text === undefined
    ? []
    : [
        defineField({
          name: 'successText',
          title: 'Success text',
          type: 'text',
          rows: 2,
          fieldset: 'success',
          initialValue: success.text,
          validation: (Rule) => Rule.required(),
        }),
      ]),
  copy('returnLabel', 'Return button', success.returnLabel, 'success'),
]
