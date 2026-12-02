import { SortIcon } from '@sanity/icons/Sort'
import { Button, Flex, Stack } from '@sanity/ui'
import { useEffect, useMemo, useState } from 'react'
import { type ArrayOfObjectsInputProps, set, useClient } from 'sanity'

import { apiVersion } from '@/sanity/env'
import { isSameOrder, type SortablePerson, sortBySurname } from '@/sanity/person-sort'

/**
 * Input for arrays of People references (speakers, judges, chairs, resource authors). Renders a "Sort by surname"
 * button above the default array input; one click reorders the list in a single patch (one undo step), keeping every
 * item and its `_key`. The rule lives in src/sanity/person-sort.ts. The button shows whenever the field is editable and
 * holds two or more people; it is disabled while names load and when the list is already in order.
 */

type RefItem = { _key: string; _ref?: string }
type PersonRow = SortablePerson & { _id: string }

const QUERY = `*[_id in $ids]{_id, title, firstName, lastName}`

export function PeopleSortInput(props: ArrayOfObjectsInputProps) {
  const { onChange, readOnly } = props
  const value = useMemo(() => (props.value ?? []) as RefItem[], [props.value])
  // Drafts over published: a reference may point at a person who is not published yet.
  const client = useClient({ apiVersion })
  const drafts = useMemo(() => client.withConfig({ perspective: 'drafts', useCdn: false }), [client])
  const [loaded, setLoaded] = useState<{ idsKey: string; people: Map<string, SortablePerson> } | null>(null)

  const ids = useMemo(() => [...new Set(value.map((item) => item._ref).filter(Boolean))].sort() as string[], [value])
  const idsKey = ids.join(',')

  useEffect(() => {
    if (ids.length < 2) {
      return
    }

    let cancelled = false

    drafts
      .fetch<PersonRow[]>(QUERY, { ids })
      .then((rows) => {
        if (!cancelled) {
          setLoaded({ idsKey, people: new Map(rows.map((row) => [row._id, row])) })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoaded(null)
        }
      })

    return () => {
      cancelled = true
    }
    // idsKey stands for ids.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, drafts])

  // Only against the people fetched for the current list, so a just-added person is never sorted as missing.
  const people = loaded?.idsKey === idsKey ? loaded.people : null
  const sorted = useMemo(() => (people ? sortBySurname(value, (item) => item._ref, people) : null), [people, value])
  const showButton = !readOnly && value.length > 1
  const alreadySorted = sorted !== null && isSameOrder(value, sorted)

  return (
    <Stack gap={2}>
      {showButton && (
        <Flex justify="flex-end">
          <Button
            icon={SortIcon}
            mode="ghost"
            fontSize={1}
            padding={2}
            text={alreadySorted ? 'Sorted by surname' : 'Sort by surname'}
            disabled={sorted === null || alreadySorted}
            onClick={() => sorted && onChange(set(sorted))}
          />
        </Flex>
      )}
      {props.renderDefault(props)}
    </Stack>
  )
}
