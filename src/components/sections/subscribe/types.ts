import type { SignupLocation } from '@/lib/analytics'
import type { SubscribeModalTextField } from '@/lib/subscribe'

/** The copy fields of the pop-up as the page gets them, from its document. */
export type SubscribeModalText = Record<SubscribeModalTextField, string>

// `checked`: ticked when the pop-up opens, unless the opener names its own ticks.
export type SubscribeInterestOption = { key: string; label: string; locked: boolean; checked: boolean }

/**
 * What the page gives the browser for a brand's pop-up: copy, interest keys with their labels, and the privacy link.
 * No Brevo attribute name, list or template. Country and Industry come from SUBSCRIBE_OPTIONS_ENDPOINT when it opens.
 */
export type SubscribeModalData = {
  text: SubscribeModalText
  // The consent text split around the Privacy Policy link; `href` is null when the link has no route.
  consent: { before: string; after: string; href: string | null }
  interests: SubscribeInterestOption[]
  // ClearView: no heading above the interests, none always ticked, and at least one must be ticked.
  chooseAny: boolean
}

/**
 * Filled in from ClearView "Stay informed": its email, and the interest keys to tick in place of the defaults (the
 * pop-up's interests that set the same Brevo attributes as the block's ticked options).
 */
export type SubscribePrefill = { email?: string; interests?: string[] }

export type SubscribeOpenOptions = {
  // Where focus goes when the pop-up closes; else the element focused before it opened.
  returnFocus?: HTMLElement | null
  prefill?: SubscribePrefill
  // The opener, sent with `newsletter_signup` on success.
  location?: SignupLocation
}
