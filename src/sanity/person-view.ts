import { stegaClean } from 'next-sanity'

import type { PersonView } from '@/lib/person'

import { toImage } from './image'

/** A person as the PERSON fragment projects them (fragments.ts). */
export type PersonData = {
  _id: string
  title: string | null
  jobTitle: string | null
  company: string | null
  photo: Parameters<typeof toImage>[0]
  bio: PersonView['bio']
}

const filled = (value: string | null | undefined): value is string => Boolean(stegaClean(value)?.trim())

/** The person as card props; null without a name (an unpublished or deleted person dereferences to null too). */
export function toPerson(person: PersonData | null | undefined): PersonView | null {
  if (!person || !filled(person.title)) {
    return null
  }

  return {
    key: person._id,
    name: person.title,
    jobTitle: filled(person.jobTitle) ? person.jobTitle : null,
    company: filled(person.company) ? person.company : null,
    photo: toImage(person.photo),
    bio: Array.isArray(person.bio) && person.bio.length > 0 ? person.bio : null,
  }
}
