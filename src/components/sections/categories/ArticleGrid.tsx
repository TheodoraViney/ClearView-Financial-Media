import { ArrowLink } from '@/components/ui/ArrowLink'
import { ArticleCard } from '@/components/ui/ArticleCard'
import type { CategoriesCardView } from '@/lib/categories'
import { formatLongDate } from '@/lib/dates'

// One column below md, two from it. A card is at most (948 − 32) / 2 = 458px wide from the header breakpoint.
const CARD_SIZES = '(min-width: 75rem) 460px, (min-width: 48rem) 50vw, 100vw'

const GRID = 'grid grid-cols-1 gap-x-8 gap-y-12 md:grid-cols-2'

/**
 * The list's cards, two per row; or the empty state when the filters match nothing.
 */
export function ArticleGrid({
  items,
  readLabel,
  empty,
  className,
}: {
  items: CategoriesCardView[]
  readLabel: string
  /** Shown instead of the cards when there are none: the text and, while filters are set, the clear link. */
  empty: { text: string; clear: { label: string; href: string } | null } | null
  className?: string
}) {
  if (items.length === 0) {
    return empty ? (
      <div className={className}>
        {/* No space under it: the archive note (or the next block) sets its own margin (design v1.3 no results). */}
        <div className="flex flex-col items-start gap-4 border-t border-border pt-10">
          <p className="text-base leading-copy text-grey">{empty.text}</p>
          {empty.clear && (
            <ArrowLink href={empty.clear.href} variant="accent" hover="fade">
              {empty.clear.label}
            </ArrowLink>
          )}
        </div>
      </div>
    ) : null
  }

  return (
    <div className={className}>
      <Cards items={items} readLabel={readLabel} />
    </div>
  )
}

function Cards({ items, readLabel }: { items: CategoriesCardView[]; readLabel: string }) {
  return (
    <ul className={GRID}>
      {items.map((item) => {
        const date = formatLongDate(item.publishedAt)

        return (
          <li key={item.key} className="flex min-w-0">
            <ArticleCard
              variant="grid"
              href={item.href}
              title={item.title}
              image={item.image}
              sizes={CARD_SIZES}
              readLabel={readLabel}
              meta={[
                ...(item.category ? [item.category.label] : []),
                ...(date && item.publishedAt ? [<time key="date" dateTime={item.publishedAt}>{date}</time>] : []),
              ]}
              className="w-full"
            />
          </li>
        )
      })}
    </ul>
  )
}
