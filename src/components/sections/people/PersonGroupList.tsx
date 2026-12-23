import { cx } from '@/components/ui/cx'
import type { PersonView } from '@/lib/person'

import { PersonCard } from './PersonCard'

export type PersonGroupView = {
  key: string
  /** The group name above its people; null when the group has none. */
  name: string | null
  people: PersonView[]
}

// One card a row, two once the nearest `@container` is 504 wide, three from 844.
const CARDS = 'grid @cards-2:grid-cols-2 @cards-3:grid-cols-3'

/**
 * Named groups of people 48 apart (awards judging panels, Editorial Board regions): each group's name (18/23.4 500)
 * and its people 1 / 2 / 3 a row by the width of the nearest `@container` (gap 40 / 32), 24 below it. A name with a
 * biography opens it in a dialog. `headingAs` is the group name's level; the people's names are one level below it, and
 * h3 in a group without a name. `as="section"` makes each named group a region landmark; the default is a
 * labelled group.
 */
export function PersonGroupList({
  groups,
  idPrefix,
  headingAs: Heading,
  as = 'div',
}: {
  groups: PersonGroupView[]
  /** Prefix of each group heading's id, unique on the page. */
  idPrefix: string
  headingAs: 'h2' | 'h3'
  as?: 'div' | 'section'
}) {
  const nameAs = Heading === 'h2' ? 'h3' : 'h4'

  return (
    <div className="flex flex-col gap-12">
      {groups.map((group) => {
        const headingId = `${idPrefix}-${group.key}`
        const Group = as

        return (
          <Group
            key={group.key}
            role={as === 'div' ? 'group' : undefined}
            aria-labelledby={group.name ? headingId : undefined}
            className="flex min-w-0 flex-col gap-6"
          >
            {group.name && (
              <Heading id={headingId} className="text-title-sub font-medium">
                {group.name}
              </Heading>
            )}
            <ul className={cx(CARDS, 'items-start gap-x-8 gap-y-10')}>
              {group.people.map((person) => (
                <li key={person.key} className="flex min-w-0 flex-col">
                  <PersonCard person={person} nameAs={group.name ? nameAs : 'h3'} />
                </li>
              ))}
            </ul>
          </Group>
        )
      })}
    </div>
  )
}
