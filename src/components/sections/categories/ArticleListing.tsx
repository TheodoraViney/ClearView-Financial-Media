import { cx } from '@/components/ui/cx'
import { InfoNote } from '@/components/ui/InfoNote'
import { Pagination } from '@/components/ui/Pagination'
import { type ArticleListingView, hasFilters } from '@/lib/categories'

import { ArticleGrid } from './ArticleGrid'
import { CategoryFilters, FILTER_LINK_REL } from './CategoryFilters'
import { FeaturedStory } from './FeaturedStory'
import { PAD, SECTION } from './layout'

/**
 * The Categories page's articles list, in the main column under the page heading: the filter bar (sticky, 16px under
 * the heading), the featured story (page 1), the card grid with Banner 3 (or the empty state), the archive note and
 * pagination. A fragment: its parts are the column's own rows, so the bar sticks for the whole column.
 *
 * Design v1.3: the archive note sits 64 (40 on mobile) under the cards, or 40 (32) under the empty state, and the
 * pagination follows 32 below it without a rule. Without the note (its labels empty) the pagination keeps the v1.2
 * look: a rule 64 (40) under the cards, 32 above the page numbers. No results: no featured story and no pagination
 * (a single page), only the empty state and the note.
 */
export function ArticleListing({ view }: { view: ArticleListingView }) {
  const { labels } = view
  const empty = !view.featured && view.items.length === 0

  return (
    <>
      <CategoryFilters filters={view.filters} state={view.state} labels={labels} className={`${PAD} mt-4`} />

      {view.featured && (
        <div className={`${PAD} mt-6 md:mt-8`}>
          <FeaturedStory story={view.featured} readLabel={labels.readArticleLabel} />
        </div>
      )}

      <ArticleGrid
        items={view.items}
        readLabel={labels.readArticleLabel}
        // Page 1 with only the featured story has no cards and no empty state.
        empty={
          empty
            ? {
                text: labels.emptyStateText,
                clear: view.filters.clearHref ? { label: labels.clearFiltersLabel, href: view.filters.clearHref } : null,
              }
            : null
        }
        className={cx(PAD, empty ? 'pt-6 md:pt-8' : 'pt-10')}
      />

      {view.archiveNote && (
        <div className={PAD}>
          <InfoNote
            text={view.archiveNote.text}
            action={{ label: view.archiveNote.buttonLabel, href: view.archiveNote.href }}
            label="About this page"
            className={empty ? 'mt-8 md:mt-10' : SECTION}
          />
        </div>
      )}

      <div className={PAD}>
        <Pagination
          pages={view.pagination.pages}
          previousHref={view.pagination.previousHref}
          nextHref={view.pagination.nextHref}
          previousLabel={labels.previousLabel}
          nextLabel={labels.nextLabel}
          // The pages of the unfiltered list stay followable: they are indexable and reach every post.
          rel={hasFilters(view.state) ? FILTER_LINK_REL : undefined}
          className={view.archiveNote ? 'mt-8' : cx('border-t border-border pt-8', SECTION)}
        />
      </div>
    </>
  )
}
