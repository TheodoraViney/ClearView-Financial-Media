import { Button } from './Button'
import { cx } from './cx'
import { Icon } from './Icon'

/**
 * An info note with a link button (WB category v1.3 `archive-info-banner`): the brand tint panel with an
 * `accent-subtle` border, a 24px accent info icon beside 16/22.4 500 text, and an accent outline button that takes a
 * deeper tint on hover. A row from md (text flexes, button 44 then 40 from `header`); a column on mobile with the button
 * full width. `role="note"`, named by `label` (screen-reader text). The caller sets the margin.
 */
export function InfoNote({
  text,
  action,
  label,
  className,
}: {
  text: string
  action: { label: string; href: string }
  /** Accessible name of the note. */
  label: string
  className?: string
}) {
  return (
    <aside
      role="note"
      aria-label={label}
      className={cx(
        'flex flex-col items-stretch gap-x-6 gap-y-4 rounded-sm border border-accent-subtle bg-surface-hover p-4 md:flex-row md:items-center md:p-6',
        className,
      )}
    >
      <div className="flex min-w-0 flex-auto items-start gap-4">
        <Icon name="info" className="-mt-px size-6 text-accent" />
        <p className="text-base leading-copy font-medium text-pretty text-foreground">{text}</p>
      </div>
      <Button
        href={action.href}
        variant="outline-accent-on-tint"
        size="compact"
        padding="wide"
        motion="out"
        className="whitespace-nowrap"
      >
        {action.label}
      </Button>
    </aside>
  )
}
