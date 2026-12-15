import { Badge, type BadgeTone, Card, Stack, Text } from '@sanity/ui'
import { useEffect, useMemo, useState } from 'react'
import { defineField, useClient, useFormValue } from 'sanity'

import { AWARDS_PROGRAMME_PAGE_ID, EVENT_PAGE_ID } from '@/brands'
import { type EditionStatus, editionStatus, editionStatusLabelKey } from '@/lib/awards-status'
import { ukToday } from '@/lib/dates'
import { isUpcomingEvent } from '@/lib/event-page'
import { apiVersion } from '@/sanity/env'

/**
 * "Status on the site" for an awards edition or a conference event: a read-only field whose input never writes, so no
 * value is stored. Computed from the form's current values, so it follows the editor's changes before a save. The rules
 * are the site's own (editionStatus, isUpcomingEvent) with today's UK date; the labels are read from the published page
 * texts document, falling back to the schema's initial values.
 */

type Kind = 'awardsProgramme' | 'conferenceEvent'
type Labels = Record<string, string | null | undefined>
type WinnerRow = { category?: { _ref?: string }; company?: { _ref?: string } }

const SOURCES: Record<Kind, { id: string; fallback: Record<string, string>; from: string }> = {
  awardsProgramme: {
    id: AWARDS_PROGRAMME_PAGE_ID,
    from: 'From the nomination dates, the start date and the winners.',
    fallback: {
      launchingSoonLabel: 'Launching soon',
      submissionsOpenLabel: 'Submissions open',
      ceremonyDueLabel: 'Ceremony due',
      announcementDueLabel: 'Public announcement due',
      winnersAnnouncedLabel: 'Winners announced',
    },
  },
  conferenceEvent: {
    id: EVENT_PAGE_ID,
    from: 'From the start and end dates.',
    fallback: { upcomingLabel: 'Upcoming', pastLabel: 'Past event' },
  },
}

const EDITION_TONES: Record<EditionStatus, BadgeTone> = {
  launchingSoon: 'caution',
  submissionsOpen: 'positive',
  ceremonyDue: 'default',
  winnersAnnounced: 'primary',
}

type Status = { key: string; tone: BadgeTone } | { key: null; reason: string }

function useStatus(kind: Kind): Status {
  const opening = useFormValue(['nominationsOpeningDate']) as string | undefined
  const closing = useFormValue(['nominationsClosingDate']) as string | undefined
  const startDate = useFormValue(['startDate']) as string | undefined
  const endDate = useFormValue(['endDate']) as string | undefined
  const winners = useFormValue(['winners']) as WinnerRow[] | undefined
  const publicAnnouncement = useFormValue(['publicAnnouncement']) as boolean | undefined
  const today = ukToday()

  if (kind === 'conferenceEvent') {
    return isUpcomingEvent({ startDate, endDate }, today)
      ? { key: 'upcomingLabel', tone: 'positive' }
      : { key: 'pastLabel', tone: 'default' }
  }

  // The site counts a winner row once its category and company both resolve; here, once both are picked.
  const hasWinners = (winners ?? []).some((row) => row.category?._ref && row.company?._ref)
  const status = editionStatus(
    { nominationsOpeningDate: opening, nominationsClosingDate: closing, startDate, hasWinners },
    today,
  )

  if (status) {
    return { key: editionStatusLabelKey(status, publicAnnouncement), tone: EDITION_TONES[status] }
  }

  return {
    key: null,
    reason: startDate ? 'the ceremony has passed and no winners are added.' : 'no current nominations or ceremony date.',
  }
}

function useLabels(kind: Kind): Labels | null {
  const client = useClient({ apiVersion })
  const published = useMemo(() => client.withConfig({ perspective: 'published' }), [client])
  const [labels, setLabels] = useState<Labels | null>(null)
  const { id, fallback } = SOURCES[kind]

  useEffect(() => {
    let cancelled = false

    published
      .fetch<Labels | null>(`*[_id == $id][0]{ ${Object.keys(fallback).join(', ')} }`, { id })
      .then((row) => !cancelled && setLabels(row))
      .catch(() => !cancelled && setLabels(null))

    return () => {
      cancelled = true
    }
  }, [published, id, fallback])

  return labels
}

function RecordStatusInput({ kind }: { kind: Kind }) {
  const status = useStatus(kind)
  const labels = useLabels(kind)
  const { fallback, from } = SOURCES[kind]

  return (
    <Card padding={3} radius={2} border tone={status.key !== null ? status.tone : 'caution'}>
      <Stack gap={3}>
        {status.key !== null ? (
          <div>
            <Badge tone={status.tone}>{labels?.[status.key] || fallback[status.key]}</Badge>
          </div>
        ) : (
          <Text size={1}>No status on the site: {status.reason}</Text>
        )}
        <Text size={1} muted>
          {from}
        </Text>
      </Stack>
    </Card>
  )
}

/** The field, placed after the dates it reads. Never stored: the input has no onChange call. */
export const siteStatusField = (kind: Kind, group: string) =>
  defineField({
    name: 'siteStatus',
    title: 'Status on the site',
    type: 'string',
    group,
    readOnly: true,
    // Never holds a value; kept out of the Studio search.
    options: { search: { weight: 0 } },
    components: {
      input: function SiteStatusInput() {
        return <RecordStatusInput kind={kind} />
      },
    },
  })
