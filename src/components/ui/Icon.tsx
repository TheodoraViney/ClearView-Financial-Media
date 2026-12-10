import type { SVGProps } from 'react'

import { cx } from './cx'
import { BarChartIcon } from './icons/bar-chart'
import { CardChevronIcon } from './icons/card-chevron'
import { CheckIcon } from './icons/check'
import { CheckSmIcon } from './icons/check-sm'
import { ChevronLeftIcon } from './icons/chevron-left'
import { ChevronDownIcon } from './icons/chevron-down'
import { ChevronRightIcon } from './icons/chevron-right'
import { CloseIcon } from './icons/close'
import { CloseSmIcon } from './icons/close-sm'
import { CommentIcon } from './icons/comment'
import { CpuChipIcon } from './icons/cpu-chip'
import { DisclosureChevronIcon } from './icons/disclosure-chevron'
import { DocumentIcon } from './icons/document'
import { DownloadIcon } from './icons/download'
import { DownloadTrayIcon } from './icons/download-tray'
import { DropdownChevronIcon } from './icons/dropdown-chevron'
import { GlassesIcon } from './icons/glasses'
import { InfoIcon } from './icons/info'
import { LinkIcon } from './icons/link'
import { MenuIcon } from './icons/menu'
import { MenuCloseIcon } from './icons/menu-close'
import { PeopleMovesIcon } from './icons/people-moves'
import { PieChartIcon } from './icons/pie-chart'
import { PlayIcon } from './icons/play'
import { PublicIcon } from './icons/public'
import { RowChevronIcon } from './icons/row-chevron'
import { SearchIcon } from './icons/search'
import { SelectChevronIcon } from './icons/select-chevron'
import { ShareIcon } from './icons/share'
import { StarIcon } from './icons/star'
import { StatArticleIcon } from './icons/stat-article'
import { StatGlobeIcon } from './icons/stat-globe'
import { StatPublicIcon } from './icons/stat-public'
import { StatSearchIcon } from './icons/stat-search'
import { StatStarIcon } from './icons/stat-star'
import { StatUserIcon } from './icons/stat-user'
import { TickIcon } from './icons/tick'
import { UserIcon } from './icons/user'

export const iconMap = {
  'chevron-right': ChevronRightIcon,
  'chevron-left': ChevronLeftIcon,
  'chevron-down': ChevronDownIcon,
  'card-chevron': CardChevronIcon,
  'row-chevron': RowChevronIcon,
  play: PlayIcon,
  search: SearchIcon,
  close: CloseIcon,
  'close-sm': CloseSmIcon,
  menu: MenuIcon,
  'menu-close': MenuCloseIcon,
  download: DownloadIcon,
  'download-tray': DownloadTrayIcon,
  check: CheckIcon,
  'check-sm': CheckSmIcon,
  'select-chevron': SelectChevronIcon,
  'dropdown-chevron': DropdownChevronIcon,
  'disclosure-chevron': DisclosureChevronIcon,
  tick: TickIcon,
  star: StarIcon,
  public: PublicIcon,
  document: DocumentIcon,
  glasses: GlassesIcon,
  info: InfoIcon,
  comment: CommentIcon,
  'people-moves': PeopleMovesIcon,
  'stat-article': StatArticleIcon,
  'stat-globe': StatGlobeIcon,
  'stat-star': StatStarIcon,
  'stat-public': StatPublicIcon,
  'stat-search': StatSearchIcon,
  'stat-user': StatUserIcon,
  share: ShareIcon,
  link: LinkIcon,
  'pie-chart': PieChartIcon,
  'cpu-chip': CpuChipIcon,
  user: UserIcon,
  'bar-chart': BarChartIcon,
} as const

export type IconName = keyof typeof iconMap

export type IconProps = SVGProps<SVGSVGElement> & {
  name: IconName
}

// Decorative by default. To expose one, pass aria-hidden={false} with role="img" and aria-label.
export function Icon({ name, className, ...props }: IconProps) {
  const Component = iconMap[name]

  return <Component aria-hidden="true" {...props} className={cx('block shrink-0', className)} />
}
