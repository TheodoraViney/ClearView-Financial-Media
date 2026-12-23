import { stegaClean } from 'next-sanity'

import { EditorialBoard as EditorialBoardSection } from '@/components/sections/people/EditorialBoard'
import type { PersonGroupView } from '@/components/sections/people/PersonGroupList'
import { toPerson } from '@/sanity/person-view'

import type { BlockProps } from './types'

/**
 * Editorial Board: breadcrumb, H1, introduction, then the Editorial Board document's regions in their stored order.
 * People unpublished or deleted after picking dereference to null and are left out, and so is a region left with no
 * one. Text keeps stega.
 */
export function EditorialBoard({ block }: BlockProps<'editorialBoardBlock'>) {
  const regions: PersonGroupView[] = (block.regions ?? [])
    .map((region) => ({
      key: region._key,
      name: stegaClean(region.name)?.trim() ? region.name : null,
      people: (region.people ?? []).flatMap((person) => toPerson(person) ?? []),
    }))
    .filter((region) => region.people.length > 0)

  return (
    <EditorialBoardSection
      headingId={`${block._key}-heading`}
      breadcrumb={[{ label: block.breadcrumbHomeLabel ?? '', href: '/' }, { label: block.breadcrumbLabel ?? '' }]}
      title={block.title ?? ''}
      intro={block.intro?.length ? block.intro : null}
      regions={regions}
    />
  )
}
