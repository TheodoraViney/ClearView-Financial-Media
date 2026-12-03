import { stegaClean } from 'next-sanity'

import { type Definition, DefinitionList } from './DefinitionList'
import { cx } from './cx'

// Labels: `small` 13 grey in a 140px column (article-fact-box default); opt-in `body` 16/22.4 grey in a 220px column
// (label-size body, label-width 220: the article Key takeaways).
const LABELS = {
  small: 'default',
  body: 'takeaways',
} as const

/**
 * A fact box (design article-fact-box, `surface`): an optional title, label / value rows divided by rules and an
 * optional source line under a rule, on a light grey panel with a 1px border, 16px padding, 24 from md. The rows are
 * stacked on mobile and side by side from md.
 */
export function FactBox({
  title,
  facts,
  source,
  labels = 'small',
  titleAs: Title = 'p',
  className,
}: {
  title?: string | null
  facts: Definition[]
  source?: string | null
  labels?: keyof typeof LABELS
  /** The title's element: a styled paragraph by default, a heading where the box has a fixed place in the outline. */
  titleAs?: 'p' | 'h2' | 'h3'
  className?: string
}) {
  return (
    <aside
      aria-label={stegaClean(title) || undefined}
      className={cx('flex min-w-0 flex-col gap-4 rounded-sm border border-border bg-surface-subtle p-4 md:p-6', className)}
    >
      {title && <Title className="text-base leading-title font-medium break-words text-pretty">{title}</Title>}
      <DefinitionList variant={LABELS[labels]} items={facts} />
      {source && <p className="border-t border-border pt-4 text-caption text-pretty text-grey">{source}</p>}
    </aside>
  )
}
