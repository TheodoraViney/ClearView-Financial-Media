import { stegaClean } from 'next-sanity'

import { type CompanySponsoredContentView, LIST_ANCHORS } from '@/lib/company-engagement'

import { CardList } from './CardList'
import { EngagementSection } from './EngagementSection'

const sameText = (a: string | null | undefined, b: string | null | undefined) =>
  (stegaClean(a) ?? '').trim().toLowerCase() === (stegaClean(b) ?? '').trim().toLowerCase()

/**
 * Sponsored content: the sponsored and the contributed posts, each group under its label and paged on its own. A label
 * that repeats the section heading ("Sponsored content" under "Sponsored content") is a caption, not a second heading.
 */
export function CompanySponsoredContent({ view }: { view: CompanySponsoredContentView }) {
  return (
    <EngagementSection id={LIST_ANCHORS.sponsored} heading={view.heading} intro={view.intro}>
      {view.groups.map((group) => (
        <div
          key={group.key}
          id={group.key === 'contributed' ? LIST_ANCHORS.contributed : undefined}
          className="flex scroll-mt-8 flex-col gap-4 not-first:mt-6"
        >
          {sameText(group.label, view.heading?.text) ? (
            <p className="text-caption leading-none font-medium text-grey">{group.label}</p>
          ) : (
            <h3 className="text-caption leading-none font-medium text-grey">{group.label}</h3>
          )}
          <CardList list={group.list} label={group.label} />
        </div>
      ))}
    </EngagementSection>
  )
}
