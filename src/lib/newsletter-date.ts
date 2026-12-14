// The issue date of a newsletter, in the publication's date format. Shared by the Studio schema and the email renderer
// (server). No server or Studio imports here.

export const NEWSLETTER_DATE_FORMATS = [
  { title: 'Monday 14 December 2026', value: 'uk' },
  { title: 'Monday December 14, 2026', value: 'us' },
] as const

export type NewsletterDateFormat = (typeof NEWSLETTER_DATE_FORMATS)[number]['value']

/** The issue date, UK time: "Monday 14 December 2026", or "Monday December 14, 2026" in the US format. */
export function formatIssueDate(date: Date, format: NewsletterDateFormat): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? ''

  return format === 'us'
    ? `${part('weekday')} ${part('month')} ${part('day')}, ${part('year')}`
    : `${part('weekday')} ${part('day')} ${part('month')} ${part('year')}`
}

/** The email subject: the publication's subject from Brand settings, then the issue date. */
export const newsletterSubject = (subject: string, date: Date, format: NewsletterDateFormat): string =>
  `${subject} ${formatIssueDate(date, format)}`
