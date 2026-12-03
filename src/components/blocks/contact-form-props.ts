import type { BrandKey } from '@/brands'
import type { ContactFormFieldsProps } from '@/components/sections/ContactForm.client'
import { splitConsentText } from '@/lib/consent-text'
import { CONTACT_FORM_FIELDS, type ContactFormFieldName } from '@/lib/enquiry-form'
import { resolveHref } from '@/lib/links'

import type { BlockOf } from './types'

/**
 * The contact form's props from a Contact form or Contact form panel block. Every string keeps stega for
 * click-to-edit; the privacy link goes through resolveHref (scheme allowlist), and the consent text is split on its
 * `{link}` token as in the pop-up.
 */
export function contactFormProps(block: BlockOf<'contactForm' | 'contactPanel'>, brand: BrandKey): ContactFormFieldsProps {
  const labels = Object.fromEntries(
    CONTACT_FORM_FIELDS.map(({ name, labelField }) => [name, block[labelField] ?? '']),
  ) as Record<ContactFormFieldName, string>

  return {
    labels,
    optionalMarker: block.optionalMarker ?? '',
    consent: {
      ...splitConsentText(block.consentText ?? ''),
      linkLabel: block.privacyLinkLabel ?? '',
      href: resolveHref(block.privacyLink, brand),
    },
    submitLabel: block.submitLabel ?? '',
    errors: {
      firstName: block.firstNameError ?? '',
      lastName: block.lastNameError ?? '',
      jobTitle: block.jobTitleError ?? '',
      company: block.companyError ?? '',
      emailMissing: block.emailMissingError ?? '',
      emailInvalid: block.emailInvalidError ?? '',
      message: block.messageError ?? '',
      consent: block.consentError ?? '',
    },
    sendError: block.sendErrorMessage ?? '',
    successMessage: block.successMessage ?? '',
    returnLabel: block.returnLabel ?? '',
  }
}
