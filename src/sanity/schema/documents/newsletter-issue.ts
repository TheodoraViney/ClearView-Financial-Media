import { EnvelopeIcon } from '@sanity/icons/Envelope'
import {
  type ConditionalPropertyCallback,
  defineArrayMember,
  defineField,
  defineType,
  type ReferenceFilterResolver,
} from 'sanity'

import { isEditorialBrandKey } from '@/brands'
import { ISSUE_BANNER_CHOICES, NEWSLETTER_BANNERS, type NewsletterBannerSlot } from '@/lib/newsletter-banners'
import { isLockedStatus } from '@/lib/newsletter-status'
import { NewsletterPostsInput } from '@/sanity/components/newsletter-posts-input'

import { brevoSegmentField } from '../fields'
import { bannerFields } from '../newsletter-banner'

const STATUS_OPTIONS = [
  { title: 'Draft', value: 'draft' },
  { title: 'Scheduled', value: 'scheduled' },
  { title: 'Sent', value: 'sent' },
  { title: 'Cancelled', value: 'cancelled' },
]

// The Brevo account timezone. Sanity stores datetimes as UTC ISO strings; this only sets what the editor sees and types.
const UK_TIME = { displayTimeZone: 'Europe/London', allowTimeZoneSwitch: false }

const lockedByStatus: ConditionalPropertyCallback = ({ document }) => isLockedStatus(document?.status)

const LOCKED_NOTE = 'Locked once the issue is scheduled or sent; use Cancel to change a scheduled issue.'

// Published posts of the issue's own brand. An issue without a brand matches nothing.
// The picker searches through a perspective, where every `_id` is already the published id,
// so a `drafts.**` id filter would match nothing. The `published` perspective hides
// never-published posts and reads `brands` from the live version of a post with a pending draft.
// Posts set with Schedule publish cannot be offered here (a filter can only narrow the Studio's perspective stack,
// which holds no other release); NewsletterPostsInput lists them under the field instead.
const postsOfIssueBrand: ReferenceFilterResolver = ({ document }) => ({
  filter: '$brand in brands',
  params: { brand: (document as { brand?: string }).brand ?? '' },
  perspective: 'published',
})

const usesOwnBanner = (parent: unknown) => (parent as { use?: string } | undefined)?.use === 'own'

/**
 * A banner place of the issue: the brand's banner from Brand settings → Newsletter (the default), the issue's own, or
 * none. The image and link show only for an own banner.
 */
const bannerField = (slot: NewsletterBannerSlot) => {
  const { title, width, height, where } = NEWSLETTER_BANNERS[slot]

  return defineField({
    name: slot,
    title: `${title} (${width} × ${height})`,
    type: 'object',
    group: 'content',
    description: `Sponsor banner ${where}. ${LOCKED_NOTE}`,
    readOnly: lockedByStatus,
    fields: [
      defineField({
        name: 'use',
        title: 'Show',
        type: 'string',
        options: { list: [...ISSUE_BANNER_CHOICES], layout: 'radio', direction: 'horizontal' },
        initialValue: 'brand',
      }),
      ...bannerFields(slot, { hidden: ({ parent }) => !usesOwnBanner(parent), required: usesOwnBanner }),
    ],
  })
}

/**
 * One daily email of an editorial publication, sent as a Brevo email campaign.
 *
 * Created only inside a publication folder, whose template sets `brand`.
 * The Sending fields are written by the server from Brevo's answers and are
 * read-only in Studio.
 */
export const newsletterIssue = defineType({
  name: 'newsletterIssue',
  title: 'Newsletter issue',
  type: 'document',
  icon: EnvelopeIcon,
  groups: [
    { name: 'content', title: 'Content', default: true },
    { name: 'sending', title: 'Sending' },
  ],
  fields: [
    defineField({
      name: 'brand',
      title: 'Brand',
      type: 'string',
      group: 'content',
      hidden: true,
      validation: (Rule) =>
        Rule.required().custom((value) =>
          !value || isEditorialBrandKey(value)
            ? true
            : 'Create the issue inside a publication folder',
        ),
    }),
    bannerField('topBanner'),
    defineField({
      name: 'posts',
      title: 'Posts',
      type: 'array',
      group: 'content',
      description: `A new issue starts with the latest articles. Refresh articles takes the latest ones live by "Scheduled for", including articles set with Schedule publish, so set it first. The order here is the order in the email. ${LOCKED_NOTE}`,
      readOnly: lockedByStatus,
      components: { input: NewsletterPostsInput },
      of: [
        defineArrayMember({
          type: 'reference',
          to: [{ type: 'post' }],
          // Weak, so an issue can hold a post set with Schedule publish before it goes live; Studio's reference
          // validation rejects a strong one. The server checks every post is live, or goes live in time, before sending.
          weak: true,
          options: { filter: postsOfIssueBrand, disableNew: true },
        }),
      ],
      validation: (Rule) => Rule.required().min(1).unique(),
    }),
    bannerField('bottomBanner'),
    brevoSegmentField('segment', {
      title: 'Segment',
      description: `The Brevo segment that gets this issue, for example the publication's newsletter readers. To try an issue first, pick a small test segment. ${LOCKED_NOTE}`,
      group: 'sending',
      readOnly: lockedByStatus,
      required: true,
    }),
    defineField({
      name: 'scheduledAt',
      title: 'Scheduled for',
      type: 'datetime',
      group: 'sending',
      description: `UK time. Set a date and time, then use Schedule. Leave empty to send with Send now. ${LOCKED_NOTE}`,
      options: UK_TIME,
      readOnly: lockedByStatus,
      // Checked only before scheduling: a scheduled or sent issue keeps its date once it has passed.
      validation: (Rule) =>
        Rule.custom((value, context) => {
          if (!value || isLockedStatus(context.document?.status)) {
            return true
          }

          return new Date(value).getTime() > Date.now() ? true : 'Choose a time in the future'
        }),
    }),
    defineField({
      name: 'status',
      title: 'Status',
      type: 'string',
      group: 'sending',
      readOnly: true,
      options: { list: STATUS_OPTIONS },
      initialValue: 'draft',
      description: 'Set by the server when the issue is scheduled, sent or cancelled.',
    }),
    // Server-written and hidden: the send date shows under the issue's name in lists, the campaign id is how the server
    // finds the campaign in Brevo (Cancel, status sync).
    defineField({
      name: 'sentAt',
      title: 'Sent at',
      type: 'datetime',
      group: 'sending',
      hidden: true,
      readOnly: true,
    }),
    defineField({
      name: 'brevoCampaignId',
      title: 'Brevo campaign id',
      type: 'number',
      group: 'sending',
      hidden: true,
      readOnly: true,
    }),
    // Server-only lock against double sends: /api/newsletter/* sets it before any Brevo call and clears it after.
    // A value older than two minutes is treated as stale (a crashed request). Never shown or edited in Studio.
    defineField({
      name: 'sendingStartedAt',
      title: 'Sending started at',
      type: 'datetime',
      group: 'sending',
      hidden: true,
      readOnly: true,
    }),
    // Server-only double-send marker: written just before Brevo's sendNow, cleared once the outcome is known. While it
    // is under ten minutes old and Brevo still reports the campaign as a draft, Send and Schedule refuse.
    defineField({
      name: 'sendRequestedAt',
      title: 'Send requested at',
      type: 'datetime',
      group: 'sending',
      hidden: true,
      readOnly: true,
    }),
  ],
  orderings: [
    {
      title: 'Created, newest first',
      name: 'createdAtDesc',
      by: [{ field: '_createdAt', direction: 'desc' }],
    },
  ],
  preview: {
    select: {
      createdAt: '_createdAt',
      status: 'status',
      scheduledAt: 'scheduledAt',
      sentAt: 'sentAt',
    },
    // The subject is the same for every issue (Brand settings → Newsletter), so an issue is named by its creation date.
    prepare({ createdAt, status, scheduledAt, sentAt }) {
      // A date typed into a draft is not scheduled yet, so it is not shown.
      const when = status === 'sent' ? sentAt : status === 'scheduled' ? scheduledAt : undefined
      const date =
        typeof when === 'string'
          ? new Date(when).toLocaleString('en-GB', {
              timeZone: 'Europe/London',
              dateStyle: 'medium',
              timeStyle: 'short',
            })
          : undefined
      const label = STATUS_OPTIONS.find((option) => option.value === status)?.title ?? 'Draft'

      return {
        title:
          typeof createdAt === 'string'
            ? `Issue of ${new Date(createdAt).toLocaleDateString('en-GB', { timeZone: 'Europe/London', dateStyle: 'medium' })}`
            : 'New issue',
        subtitle: [label, date].filter(Boolean).join(' · '),
      }
    },
  },
})
