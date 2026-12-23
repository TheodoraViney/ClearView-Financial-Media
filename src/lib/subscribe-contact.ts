import 'server-only'

import type { BrevoContact } from './brevo'
import { ATTRIBUTE } from './subscribe'

export { ATTRIBUTE }

/**
 * What the signup server (src/lib/subscribe-server.ts) and the team's signup notification
 * (src/lib/signup-notification.ts) both read on a Brevo contact.
 */

/** Brevo's value of DOUBLE_OPT-IN once a contact has clicked a confirmation email. */
const DOUBLE_OPT_IN_CONFIRMED = '1'

/** Confirmed once before, by any double opt-in, and still reachable. Only those can skip the confirmation email. */
export const isConfirmed = (contact: BrevoContact | null): contact is BrevoContact =>
  contact !== null && contact.attributes[ATTRIBUTE.doubleOptIn] === DOUBLE_OPT_IN_CONFIRMED && !contact.emailBlacklisted

/** Masks every email address in a log line. */
export const maskEmails = (text: string) => text.replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, '[email]')
