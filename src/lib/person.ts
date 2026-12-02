import type { PortableTextProps } from 'next-sanity'

import type { MediaImage } from '@/components/ui/Media'

/*
 * A person in a people list (awards judges, event speakers and chairs, agenda speakers, research contributors), as
 * plain props. Pure: no Sanity or Next runtime imports.
 */

export type PersonView = {
  key: string
  name: string
  jobTitle: string | null
  /** The person's first company. */
  company: string | null
  photo: MediaImage | null
  /** The biography; null when the person has none, and then the name opens nothing. */
  bio: PortableTextProps['value'] | null
}

// Screen-reader-only names of the biography dialog's controls, shared by every place a name opens it.
export const CLOSE_BIO_LABEL = 'Close biography'
export const openBioLabel = (name: string) => `Open biography: ${name}`
