import { cx } from './cx'
import { Icon } from './Icon'
import Link from './Link.client'
import { Media, type MediaImage } from './Media'

// The chevron beside the label: centred on the row (default), or on the label's first line for labels that wrap
// (shared-shell link-row `chevron-align="top"`: event page Related coverage).
const CHEVRON_ALIGN = {
  center: { row: 'items-center', icon: undefined },
  top: { row: 'items-start', icon: 'mt-0.5' },
}

const ROW =
  'flex min-h-14 w-full min-w-0 justify-between gap-4 border-t border-border py-4 text-base leading-title font-medium text-foreground'

/**
 * shared-shell link-row: a full-width 16/500 label with a 16px chevron, a rule above, 56px minimum (16px padding).
 * Hover: accent label and the chevron moves 2px, 180ms ease-out (awards programme marketing kit → Annual Acclaim).
 * `image` puts a cover before the label, 160px wide (224 from md) and at most A4 tall (the Acclaim magazine); it is
 * decorative, the label names the link.
 */
export function LinkRow({
  href,
  label,
  chevronAlign = 'center',
  newTab = false,
  image,
}: {
  href: string
  label: string
  chevronAlign?: keyof typeof CHEVRON_ALIGN
  /** Opens in a new tab, for links that leave the page (an Acclaim magazine's PDF). */
  newTab?: boolean
  image?: MediaImage | null
}) {
  const align = CHEVRON_ALIGN[chevronAlign]

  return (
    <Link
      href={href}
      prefetch={false}
      {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className={cx('group', ROW, align.row, 'transition-colors duration-180 ease-out hover:text-accent')}
    >
      {image ? (
        <span className="flex min-w-0 items-center gap-4">
          {/* 160px wide (224 from md) at its own ratio, cut at the bottom past 228px (320): an A4 cover fits whole. */}
          <Media
            image={{ ...image, alt: '' }}
            sizes="(min-width: 768px) 224px, 160px"
            natural
            zoom
            className="max-h-57 w-40 md:max-h-80 md:w-56"
          />
          <span className="min-w-0 text-pretty wrap-anywhere">{label}</span>
        </span>
      ) : (
        <span className="min-w-0 text-pretty wrap-anywhere">{label}</span>
      )}
      <Icon
        name="row-chevron"
        className={cx('shrink-0 transition-transform duration-180 ease-out group-hover:translate-x-0.5', align.icon)}
      />
    </Link>
  )
}
