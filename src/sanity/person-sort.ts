/**
 * Orders lists of People references by surname. Pure, shared by the Studio "Sort by surname" button
 * (src/sanity/components/people-sort-input.tsx) and scripts/sort-people-by-surname.ts.
 *
 * Key: the stored last name, cut at the first comma and without trailing post-nominals (OBE, Jr, CFA…) or leading
 * initials ("J. Randazzo"). Particles stay as stored, so "van der Linde" sorts under V. With no last name, the last
 * word of the full name, after dropping notes in brackets, honorifics and post-nominals. Ties: first name (honorific
 * dropped), then the full name. People without any name, placeholders ("zzz… More to be announced soon") and
 * references to missing people go last. Stable.
 */

export type SortablePerson = {
  title?: string | null
  firstName?: string | null
  lastName?: string | null
}

export type PersonKey = { surname: string; firstName: string; title: string }

const HONORIFIC = /^(?:(?:dr|prof|professor|sir|dame|lord|lady|the\s+hon|the\s+rt\s+hon|hon|mr|mrs|ms|miss|mx|rev)\.?\s+)+/i

// Post-nominals and generational suffixes seen in the data, plus common ones. Compared without dots, case-blind.
const POST_NOMINALS = new Set(
  [
    'jr', 'sr', 'ii', 'iii', 'iv',
    'obe', 'mbe', 'cbe', 'kbe', 'dbe', 'cmg', 'cvo', 'lvo', 'kc', 'qc', 'frs', 'mp',
    'tep', 'cfa', 'cpa', 'cfp', 'caia', 'frm', 'acca', 'fca', 'aca', 'fcsi', 'mba', 'phd', 'jd', 'llm', 'esq',
  ],
)

const PLACEHOLDER = /^\s*z{3,}/i
const BRACKETS =/\s*[([][^)\]]*[)\]]\s*/g
const LEADING_INITIALS = /^(?:\p{L}\.?\s+)+(?=\S)/u

function stripPostNominals(words: string[]): string[] {
  const out = [...words]

  while (out.length > 1 && POST_NOMINALS.has(out[out.length - 1].replace(/\./g, '').toLowerCase())) {
    out.pop()
  }

  return out
}

function clean(value: string | null | undefined): string {
  return (value ?? '').replace(BRACKETS, ' ').split(',')[0].replace(/\s+/g, ' ').trim()
}

function surnameFromLastName(lastName: string | null | undefined): string {
  const words = clean(lastName).split(' ').filter(Boolean)

  return stripPostNominals(words).join(' ').replace(LEADING_INITIALS, '')
}

function surnameFromTitle(title: string | null | undefined): string {
  const words = stripPostNominals(clean(title).replace(HONORIFIC, '').split(' ').filter(Boolean))

  return words[words.length - 1] ?? ''
}

export function personKey(person: SortablePerson | null | undefined): PersonKey | null {
  // Placeholders such as "zzzzzzzzzzz More to be announced soon" were named to sort last in WordPress; keep them last.
  if (!person || PLACEHOLDER.test(person.title ?? '')) {
    return null
  }

  const surname = surnameFromLastName(person.lastName) || surnameFromTitle(person.title)

  if (!surname) {
    return null
  }

  return {
    surname,
    firstName: clean(person.firstName).replace(HONORIFIC, ''),
    title: clean(person.title).replace(HONORIFIC, ''),
  }
}

const collator = new Intl.Collator('en', { sensitivity: 'base' })

export function compareKeys(a: PersonKey | null, b: PersonKey | null): number {
  if (!a || !b) {
    return a ? -1 : b ? 1 : 0
  }

  return (
    collator.compare(a.surname, b.surname) ||
    collator.compare(a.firstName, b.firstName) ||
    collator.compare(a.title, b.title)
  )
}

/**
 * The items in surname order; `refOf` reads each item's person id, `people` maps ids to people. Equal keys keep their
 * current order.
 */
export function sortBySurname<T>(
  items: readonly T[],
  refOf: (item: T) => string | undefined,
  people: ReadonlyMap<string, SortablePerson>,
): T[] {
  return items
    .map((item, index) => {
      const ref = refOf(item)

      return { item, index, key: personKey(ref ? people.get(ref) : null) }
    })
    .sort((a, b) => compareKeys(a.key, b.key) || a.index - b.index)
    .map(({ item }) => item)
}

export function isSameOrder<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index])
}
