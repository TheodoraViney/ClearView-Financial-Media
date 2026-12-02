import { type ReactNode } from 'react'

import { RichText } from '@/components/sections/article/ArticleBody'
import { BioDialogButton } from '@/components/ui/SpeakerBioDialog.client'
import { SpeakerCard } from '@/components/ui/SpeakerCard'
import { CLOSE_BIO_LABEL, openBioLabel, type PersonView } from '@/lib/person'

/** The biography as the dialog shows it: paragraphs 16/24, 16 apart. */
function Bio({ value }: { value: NonNullable<PersonView['bio']> }) {
  return <RichText value={value} size="loose" spacing="tight" />
}

/**
 * A person's card (shared-shell speaker-card `bio-display="modal"`): with a biography the name opens it in a dialog,
 * without one the name is plain text. Awards judges, event speakers and chairs.
 */
export function PersonCard({
  person,
  nameAs,
  tag,
}: {
  person: PersonView
  nameAs: 'h3' | 'h4'
  tag?: string | null
}) {
  const card = {
    name: person.name,
    nameAs,
    role: person.jobTitle,
    organisation: person.company,
    photo: person.photo,
    tag,
  }

  return person.bio ? (
    <SpeakerCard
      {...card}
      bio={<Bio value={person.bio} />}
      bioDisplay="modal"
      openBioLabel={openBioLabel(person.name)}
      closeBioLabel={CLOSE_BIO_LABEL}
    />
  ) : (
    <SpeakerCard {...card} />
  )
}

/**
 * Anything naming a person (an agenda speaker's name, a research contributor chip) that opens their biography when
 * they have one: `children` inside a button with `className`. Without a biography `fallback` renders instead.
 */
export function PersonBioTrigger({
  person,
  className,
  children,
  fallback,
}: {
  person: PersonView
  className: string
  children: ReactNode
  fallback: ReactNode
}) {
  if (!person.bio) {
    return fallback
  }

  return (
    <BioDialogButton
      name={person.name}
      role={person.jobTitle}
      organisation={person.company}
      photo={person.photo}
      bio={<Bio value={person.bio} />}
      openLabel={openBioLabel(person.name)}
      closeLabel={CLOSE_BIO_LABEL}
      className={className}
    >
      {children}
    </BioDialogButton>
  )
}
