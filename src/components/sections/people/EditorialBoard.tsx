import { RichText, type RichTextValue } from '@/components/sections/article/ArticleBody'
import { Breadcrumb, type BreadcrumbItem } from '@/components/ui/Breadcrumb'
import { Container } from '@/components/ui/Container'

import { type PersonGroupView, PersonGroupList } from './PersonGroupList'

export type EditorialBoardProps = {
  headingId: string
  breadcrumb: BreadcrumbItem[]
  title: string
  intro: RichTextValue | null
  regions: PersonGroupView[]
}

/**
 * The Editorial Board page. The header as the legal pages' (breadcrumb, then the H1 and an optional introduction 16
 * apart, 24 below it, the text at most 728 wide); padding 32 / 64 on mobile, 40 / 96 from md (top / bottom), sides
 * 16 / 32 / 64 (64 from 1200). 48 below the header, the regions as the awards judging panels: each a section with its
 * name (h2) and its people (names h3) 1 / 2 / 3 a row by the page column's width, 48 apart.
 */
export function EditorialBoard({ headingId, breadcrumb, title, intro, regions }: EditorialBoardProps) {
  return (
    <Container className="pt-8 pb-16 md:pt-10 md:pb-24 header:px-16">
      <article aria-labelledby={headingId} className="@container flex min-w-0 flex-col gap-12">
        <header className="flex max-w-182 flex-col gap-6">
          <Breadcrumb items={breadcrumb} />
          <div className="flex flex-col gap-4">
            <h1 id={headingId} className="text-heading-section font-medium text-pretty">
              {title}
            </h1>
            {intro && <RichText value={intro} variant="legal" />}
          </div>
        </header>

        {regions.length > 0 && <PersonGroupList groups={regions} idPrefix={`${headingId}-region`} headingAs="h2" as="section" />}
      </article>
    </Container>
  )
}
