import { stegaClean, type StegaBranded } from 'next-sanity'

import { brandPath } from '@/brands'
import type { OtherProgrammeView } from '@/lib/award-category'
import { countryName } from '@/lib/countries'
import { formatDateRange, formatWeekdayDate } from '@/lib/dates'
import {
  isUpcomingEvent,
  relatedEventItems,
  type EventAgendaPersonView,
  type EventAgendaTrackView,
  type EventPageSectionId,
  type EventPageView,
  type EventPartnerGroupView,
  type EventSpeakerGroupView,
  type EventSpeakerView,
  type EventTechDemoView,
  type RelatedCoverageItemView,
} from '@/lib/event-page'
import { EVENT_PAGE_COPY_KEYS, type EventPageCopy, type EventPageCopyKey } from '@/lib/event-page-copy'
import type { AdUnits } from '@/lib/gam'
import type { PersonView } from '@/lib/person'
import { siteFileHref } from '@/lib/sanity-files'
import { EVENT_LISTING_PATHS, isEventType, resolveHref, safeHref, sharedRecordHref } from '@/lib/links'

import { clipDescription, plainText, sectionHeading } from './awards-programme-view'
import { toImage } from './image'
import { toPartners } from './partner-view'
import { toPerson } from './person-view'
import type { AWARDS_PROGRAMME_QUERY_RESULT, EVENT_PAGE_QUERY_RESULT, RELATED_EVENTS_QUERY_RESULT } from './types'

type RecordData = StegaBranded<AWARDS_PROGRAMME_QUERY_RESULT>
type CopyData = StegaBranded<EVENT_PAGE_QUERY_RESULT>
type OthersData = StegaBranded<RELATED_EVENTS_QUERY_RESULT>

/** The conference event branch of the /events/{slug} record (AWARDS_PROGRAMME_QUERY). */
export type ConferenceEventData = Extract<NonNullable<RecordData>, { _type: 'conferenceEvent' }>

type Body = ConferenceEventData['body']
type RelatedEvent = OthersData[number]

const filled = <T extends string>(value: T | null | undefined): value is T => Boolean(stegaClean(value)?.trim())

/** A Portable Text field with at least one member, else null. */
const richText = <T extends Body>(value: T | null | undefined) => (value && value.length > 0 ? value : null)

/** The labels as the CMS holds them, stega kept for click-to-edit. Every label is required in the Studio. */
function toCopy(copy: NonNullable<CopyData>): EventPageCopy {
  return Object.fromEntries(EVENT_PAGE_COPY_KEYS.map((key) => [key, copy[key] ?? ''])) as EventPageCopy
}

const TYPE_LABELS = {
  summit: 'summitTypeLabel',
  briefing: 'briefingTypeLabel',
  webinar: 'webinarTypeLabel',
} as const satisfies Record<keyof typeof EVENT_LISTING_PATHS, EventPageCopyKey>

/** The metadata description: the start of the introduction cut at a word boundary. Null without one. */
export function eventDescription(event: ConferenceEventData): string | null {
  return clipDescription(stegaClean(plainText(event.body)))
}

/** "08:15–08:45", "08:15", or null. */
function timeRange(start: string | null | undefined, end: string | null | undefined): string | null {
  const from = stegaClean(start)?.trim()
  const to = stegaClean(end)?.trim()

  if (!from) {
    return null
  }

  return to ? `${from}–${to}` : from
}

const toSpeaker = (person: PersonView, chair: boolean): EventSpeakerView => ({ ...person, chair })

function toSpeakerGroups(event: ConferenceEventData): EventSpeakerGroupView[] {
  // A chair is listed in the event's Chairs field or marked Chair on an agenda item. A person unpublished or deleted
  // after picking dereferences to null.
  const agendaChairs = (event.agenda ?? []).flatMap((track) =>
    (track.items ?? []).flatMap((item) =>
      (item.speakers ?? []).flatMap((speaker) => (stegaClean(speaker.chair) ? (toPerson(speaker.person) ?? []) : [])),
    ),
  )
  const chairPeople = [...(event.chairs ?? []).flatMap((person) => toPerson(person) ?? []), ...agendaChairs]
  const chairs = new Set(chairPeople.map((person) => person.key))
  const groups = (event.speakerTypes ?? []).map((group) => ({
    key: group._key,
    name: group.name,
    people: (group.people ?? []).flatMap((data) => {
      const person = toPerson(data)

      return person ? [toSpeaker(person, chairs.has(person.key))] : []
    }),
  }))
  const shown = groups.filter((group) => group.people.length > 0)

  // A chair who is in no speaker group still gets a card, as in the design: added to the last group, or as the only
  // group when the event lists no speakers.
  const listed = new Set(shown.flatMap((group) => group.people.map((person) => person.key)))
  const extra = chairPeople.filter(
    (person, index) => !listed.has(person.key) && chairPeople.findIndex((p) => p.key === person.key) === index,
  )
  if (extra.length) {
    const last = shown.at(-1)
    const cards = extra.map((person) => toSpeaker(person, true))
    if (last) last.people.push(...cards)
    else shown.push({ key: 'chairs', name: null, people: cards })
  }

  // One group needs no name above it: the section heading already says what it is.
  return shown.map((group) => ({ ...group, name: shown.length > 1 && filled(group.name) ? group.name : null }))
}

type AgendaSpeakers = NonNullable<
  NonNullable<NonNullable<ConferenceEventData['agenda']>[number]['items']>[number]['speakers']
>

/**
 * An agenda item's speakers. As in the design: one speaker reads in full ("Name, Job title, Company"), several are
 * listed by name only; a chair is prefixed ("Chair: …"). Unpublished people dereference to null and do not count.
 */
function agendaPeople(speakers: AgendaSpeakers | null | undefined, chairPrefix: string): EventAgendaPersonView[] {
  const people = (speakers ?? []).flatMap((speaker) => {
    const person = toPerson(speaker.person)

    return person ? [{ key: speaker._key, chair: Boolean(stegaClean(speaker.chair)), person }] : []
  })
  const several = people.length > 1

  return people.map(({ key, chair, person }) => ({
    key,
    prefix: chair && filled(chairPrefix) ? chairPrefix : null,
    person,
    details: several ? null : [person.jobTitle, person.company].filter(filled).join(', ') || null,
  }))
}

function toAgendaTracks(event: ConferenceEventData, chairPrefix: string): EventAgendaTrackView[] {
  const tracks = (event.agenda ?? []).map((track) => ({
    key: track._key,
    title: track.title,
    items: (track.items ?? []).flatMap((item) => {
      const title = filled(item.title) ? item.title : null
      const description = richText(item.text)

      if (!title && !description) {
        return []
      }

      return [
        {
          key: item._key,
          time: timeRange(item.time, item.endTime),
          sessionType: filled(item.sessionType) ? item.sessionType : null,
          title,
          description,
          people: agendaPeople(item.speakers, chairPrefix),
        },
      ]
    }),
  }))
  const shown = tracks.filter((track) => track.items.length > 0)

  // A track title is a subheading only between several tracks.
  return shown.map((track) => ({ ...track, title: shown.length > 1 && filled(track.title) ? track.title : null }))
}

function toPartnerGroups(event: ConferenceEventData): EventPartnerGroupView[] {
  const groups = (event.sponsorTypes ?? []).map((group) => ({
    key: group._key,
    name: group.name,
    partners: toPartners(group.companies),
  }))
  const shown = groups.filter((group) => group.partners.length > 0)

  return shown.map((group) => ({ ...group, name: shown.length > 1 && filled(group.name) ? group.name : null }))
}

/** At most this many characters of a long demo description show until "Read more". */
const DEMO_EXCERPT_LENGTH = 160

/** A description up to this long shows in full, with no toggle. */
const DEMO_EXCERPT_MIN = 200

/**
 * The collapsed demo description (technology-demo-card `excerpt-length`): a text longer than DEMO_EXCERPT_MIN
 * characters cut at the last word boundary within DEMO_EXCERPT_LENGTH, its trailing punctuation dropped, plus "…".
 * Null for a shorter text, which shows in full.
 */
export function demoExcerpt(text: string | null | undefined): string | null {
  const clean = stegaClean(text)?.replace(/\s+/g, ' ').trim() ?? ''

  if (clean.length <= DEMO_EXCERPT_MIN) {
    return null
  }

  // As the design: the last space inside the first DEMO_EXCERPT_LENGTH characters, so a word ending exactly there drops.
  const cut = clean.slice(0, DEMO_EXCERPT_LENGTH)
  const boundary = cut.lastIndexOf(' ')
  const words = boundary > 0 ? cut.slice(0, boundary) : cut

  return `${words.replace(/[\s.,;:!?\-–—]+$/u, '')}…`
}

function toTechDemos(event: ConferenceEventData): EventTechDemoView[] {
  return (event.techDemos ?? []).flatMap((demo) => {
    if (!filled(demo.title)) {
      return []
    }

    const company = demo.company && filled(demo.company.title) ? demo.company.title : null

    return [
      {
        key: demo._key,
        title: demo.title,
        company,
        companyLabel: company ? stegaClean(company) : null,
        logo: toImage(demo.company?.logo),
        description: richText(demo.description),
        excerpt: demoExcerpt(demo.descriptionText),
      },
    ]
  })
}

/**
 * Related coverage: the picked articles in order, each once, labelled by its headline and linked to its final URL (on
 * the article's own publication: no post runs on ClearView). An article unpublished or deleted after picking
 * dereferences to null and is skipped.
 */
function toRelatedCoverage(event: ConferenceEventData): RelatedCoverageItemView[] {
  const seen = new Set<string>()

  return (event.relatedCoverage ?? []).flatMap((post) => {
    if (!post || seen.has(post._id) || !filled(post.title)) {
      return []
    }

    const href = resolveHref({ kind: 'internal', internal: { _type: 'post', slug: post.slug, brands: post.brands } }, 'clearview')

    if (!href) {
      return []
    }

    seen.add(post._id)

    return [{ key: post._id, label: post.title, href }]
  })
}

function toRelatedEvent(event: RelatedEvent, title: string): OtherProgrammeView {
  const date = stegaClean(event.hideDateTime) ? null : formatDateRange(stegaClean(event.startDate), stegaClean(event.endDate))

  return {
    key: event._id,
    title,
    href: sharedRecordHref('conferenceEvent', event.slug, 'clearview'),
    status: null,
    highlight: false,
    meta: [date, filled(event.venue) ? event.venue : null].filter((part): part is string => Boolean(part)),
  }
}

/** The conference event page as plain props, from the event, the event page document and the sidebar fill. */
export function toEventPageView({
  event,
  others,
  copy: rawCopy,
  ads,
  today,
}: {
  event: ConferenceEventData
  others: OthersData
  copy: NonNullable<CopyData>
  ads: AdUnits
  today: string
}): EventPageView {
  const copy = toCopy(rawCopy)
  const eventType = stegaClean(event.eventType)
  const type = isEventType(eventType) ? eventType : null
  const hideDateTime = Boolean(stegaClean(event.hideDateTime))
  const startDate = stegaClean(event.startDate)
  const endDate = stegaClean(event.endDate)
  const upcoming = isUpcomingEvent({ startDate, endDate }, today)
  const body = richText(event.body)
  const format = (event.eventFormat ?? []).filter(filled)
  const speakerGroups = toSpeakerGroups(event)
  const tracks = toAgendaTracks(event, copy.agendaChairLabel)
  const partnerGroups = toPartnerGroups(event)
  const techDemos = toTechDemos(event)
  const whyAttendPoints = (event.whyAttend?.points ?? []).filter(filled)
  const coverage = toRelatedCoverage(event)
  const report = event.postEventReport
  const reportTitle = filled(report?.title) ? report.title : null
  const reportContent = richText(report?.content)
  // The report's PDF opens from a download button under its content; left out without a button label.
  const reportPdfHref = filled(copy.reportDownloadButton) ? siteFileHref(safeHref(report?.pdfUrl)) : null
  const venue = filled(event.venue?.title) ? event.venue.title : null
  const date = hideDateTime ? null : formatWeekdayDate(startDate, endDate)
  const startTime = hideDateTime ? null : timeRange(event.startTime, event.endTime)
  const time = startTime ? [startTime, stegaClean(event.timezoneCode)?.trim()].filter(Boolean).join(' ') : null
  const venueItems = [
    { key: 'venue', label: copy.venueLabel, value: venue },
    { key: 'address', label: copy.addressLabel, value: filled(event.venue?.address) ? event.venue.address : null },
    { key: 'date', label: copy.dateLabel, value: date },
    { key: 'time', label: copy.timeLabel, value: time },
  ].flatMap((item) => (item.value ? [{ ...item, value: item.value }] : []))

  const view: Omit<EventPageView, 'nav'> = {
    title: event.title ?? '',
    breadcrumb: [
      { label: copy.breadcrumbHomeLabel, href: '/' },
      { label: copy.breadcrumbEventsLabel, href: type ? brandPath('clearview', EVENT_LISTING_PATHS[type]) : null },
      { label: event.title ?? '' },
    ],
    typeLabel: type ? copy[TYPE_LABELS[type]] : null,
    status: { label: upcoming ? copy.upcomingLabel : copy.pastLabel, prefix: `${copy.statusLabel} ` },
    date,
    venue,
    country: countryName(stegaClean(event.country)),
    logo: toImage(event.logo),
    // The event's own photo, else the default one from the event page texts.
    heroImage: toImage(event.heroImage) ?? toImage(rawCopy.defaultHeroImage),
    overview:
      body || format.length > 0
        ? {
            heading: sectionHeading(rawCopy.overviewHeading),
            body,
            format: format.length > 0 ? { label: copy.eventFormatLabel, items: format } : null,
          }
        : null,
    speakers:
      speakerGroups.length > 0
        ? {
            heading: sectionHeading(rawCopy.speakersHeading),
            groups: speakerGroups,
            chairLabel: copy.chairLabel,
          }
        : null,
    whyAttend:
      whyAttendPoints.length > 0
        ? {
            heading: sectionHeading(rawCopy.whyAttendHeading),
            intro: richText(event.whyAttend?.intro),
            points: whyAttendPoints,
          }
        : null,
    agenda: tracks.length > 0 ? { heading: sectionHeading(rawCopy.agendaHeading), tracks } : null,
    techDemos:
      techDemos.length > 0
        ? {
            heading: sectionHeading(rawCopy.techDemosHeading),
            items: techDemos,
            readMoreLabel: copy.readMoreLabel,
            showLessLabel: copy.showLessLabel,
          }
        : null,
    partners:
      partnerGroups.length > 0
        ? {
            heading: sectionHeading(rawCopy.sponsorsHeading),
            groups: partnerGroups,
            siteLabel: copy.sponsorSiteLabel,
            dialogLinkLabel: copy.sponsorDialogLinkLabel,
          }
        : null,
    venueInfo: venueItems.length > 0 ? { heading: sectionHeading(rawCopy.venueHeading), items: venueItems } : null,
    relatedCoverage: coverage.length > 0 ? { heading: sectionHeading(rawCopy.relatedCoverageHeading), links: coverage } : null,
    // Shown only with a title and content or a PDF; the title is the heading.
    postEventReport:
      reportTitle && (reportContent || reportPdfHref)
        ? {
            heading: sectionHeading(reportTitle),
            content: reportContent,
            consent: { text: copy.embedConsentText, button: copy.embedConsentButton },
            download: reportPdfHref ? { label: copy.reportDownloadButton, href: reportPdfHref } : null,
          }
        : null,
    relatedEvents: {
      heading: sectionHeading(rawCopy.relatedEventsHeading),
      items: relatedEventItems(rawCopy.relatedEvents, others, { excludeId: event._id, clean: stegaClean }).map(
        ({ event: related, title }) => toRelatedEvent(related, title),
      ),
    },
    ads: { top: ads.top, side: ads.side },
  }

  // One link per section that has content, in page order. A link whose label is not filled in yet is left out; its
  // section still shows. The post-event report, after Venue, is linked by its own title.
  const link = (id: EventPageSectionId, section: unknown, label: EventPageCopyKey) =>
    section && filled(copy[label]) ? [{ id, label: copy[label] }] : []

  return {
    ...view,
    nav: [
      ...link('overview', view.overview, 'navOverviewLabel'),
      ...link('speakers', view.speakers, 'navSpeakersLabel'),
      ...link('why-attend', view.whyAttend, 'navWhyAttendLabel'),
      ...link('agenda', view.agenda, 'navAgendaLabel'),
      ...link('technology-demos', view.techDemos, 'navTechDemosLabel'),
      ...link('sponsors-and-partners', view.partners, 'navSponsorsLabel'),
      ...link('venue', view.venueInfo, 'navVenueLabel'),
      ...(view.postEventReport && reportTitle ? [{ id: 'post-event-report' as const, label: reportTitle }] : []),
      ...link('related-coverage', view.relatedCoverage, 'navRelatedCoverageLabel'),
    ],
  }
}
