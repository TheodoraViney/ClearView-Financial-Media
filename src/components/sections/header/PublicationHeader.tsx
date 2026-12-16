import { Suspense, type ComponentType, type ReactNode } from 'react'

import { Container } from '@/components/ui/Container'
import { cx } from '@/components/ui/cx'
import Link from '@/components/ui/Link.client'

import { BrandSwitcher } from './BrandSwitcher.client'
import { CurrentHrefScope, CurrentLink } from './CurrentLink.client'
import { HeaderLogo } from './HeaderLogo'
import { HeaderSubscribe } from './HeaderSubscribe.client'
import { HeaderStateProvider } from './HeaderState.client'
import { MenuTrigger, MobileMenu } from './MobileMenu.client'
import { SearchControl } from './SearchControl.client'
import type { HeaderBrand, HeaderLink, HeaderProps } from './types'

export type PublicationHeaderProps = HeaderProps & {
  // The brand switcher next to the logo: the group's other sites, in `BRAND_KEYS` order.
  brands: HeaderBrand[]
  // Subscribe opens the subscribe pop-up.
  subscribe: { label: string } | null
}

type NavLinkComponent = ComponentType<{ href: string; newTab?: boolean; className?: string; children: ReactNode }>

// Hover and the current page both take the brand accent; the current item adds weight and a bottom bar.
// The link fills the header height (for the current bar), so its keyboard outline is drawn on the label instead:
// 2px outside the text as everywhere on the site. The list pads 4px at the sides (cancelled by a negative margin, so
// nothing moves) because it scrolls and clips overflow.
const NAV_LINK =
  'group flex h-full items-center text-sm leading-none whitespace-nowrap text-foreground transition-colors duration-180 ease-smooth hover:text-accent focus-visible:outline-none current:font-medium current:text-accent current:inset-shadow-bar'
const NAV_LABEL = 'group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-focus'

// Mobile menu rows: the current page takes the accent, without the bar.
const MENU_ROW =
  'flex min-h-12 items-center border-b border-border text-base leading-none font-medium text-foreground transition-colors duration-180 ease-out hover:text-accent current:text-accent'

function NavItems({
  links,
  LinkComponent,
  linkClassName,
  className,
}: {
  links: HeaderLink[]
  LinkComponent: NavLinkComponent
  linkClassName: string
  className?: string
}) {
  return (
    <ul className={className}>
      {links.map((link) => (
        <li key={link.key} className="flex flex-col">
          <LinkComponent href={link.href} newTab={link.newTab} className={linkClassName}>
            <span className={NAV_LABEL}>{link.label}</span>
          </LinkComponent>
        </li>
      ))}
    </ul>
  )
}

/**
 * The links with the current one marked: the most specific match, so News (`/categories?category=news`) and not
 * Categories (`/categories`) on the News list. Until the URL resolves, the plain links render.
 */
function CurrentNavItems(props: { links: HeaderLink[]; linkClassName: string; className?: string }) {
  return (
    <Suspense fallback={<NavItems {...props} LinkComponent={Link} />}>
      <CurrentHrefScope hrefs={props.links.map((link) => link.href)}>
        <NavItems {...props} LinkComponent={CurrentLink} />
      </CurrentHrefScope>
    </Suspense>
  )
}

/**
 * Publication header (WealthBriefing, WealthBriefingAsia, Family Wealth Report): logo, a flat menu
 * with the current section marked, search and Subscribe. Desktop from the `header` breakpoint;
 * below it logo, search and the menu button, with Subscribe at the end of the menu panel.
 */
export function PublicationHeader({
  logo,
  homeHref,
  brands,
  items,
  searchPlaceholder,
  searchLabels,
  subscribe,
}: PublicationHeaderProps) {
  const links = items.flatMap((item) => (item.kind === 'link' ? [item] : []))
  const hasMenu = links.length > 0 || subscribe !== null

  return (
    <header className="sticky top-0 z-40 h-header border-y border-border bg-white">
      <HeaderStateProvider>
        {/* gap-3 below md: logo, brand switcher, search and menu fit 360px with the widest logo. */}
        <Container className="flex h-full items-center justify-between gap-3 md:gap-6 header:px-16">
          <div className="flex shrink-0 items-center gap-2 self-stretch header:gap-3">
            <HeaderLogo
              logo={logo}
              homeHref={homeHref}
              className="h-header-logo-height w-header-logo header:h-10 header:w-auto"
            />
            <BrandSwitcher brands={brands} />
          </div>
          {links.length > 0 && (
            <nav aria-label="Primary" className="hidden min-w-0 flex-1 self-stretch header:flex">
              <CurrentNavItems
                links={links}
                linkClassName={NAV_LINK}
                className="-mx-1 flex min-w-0 flex-1 items-stretch justify-center-safe gap-7 overflow-x-auto px-1 scrollbar-none"
              />
            </nav>
          )}
          <div className="flex shrink-0 items-center gap-2">
            <SearchControl variant="publication" placeholder={searchPlaceholder} labels={searchLabels} />
            {subscribe && (
              <div className="hidden header:flex">
                <HeaderSubscribe placement="bar">{subscribe.label}</HeaderSubscribe>
              </div>
            )}
            {hasMenu && <MenuTrigger />}
          </div>
        </Container>
        {hasMenu && (
          <MobileMenu className="pb-6">
            {links.length > 0 && <CurrentNavItems links={links} linkClassName={MENU_ROW} />}
            {subscribe && (
              <div className={cx('flex flex-col', links.length > 0 && 'mt-5')}>
                <HeaderSubscribe placement="menu">{subscribe.label}</HeaderSubscribe>
              </div>
            )}
          </MobileMenu>
        )}
      </HeaderStateProvider>
    </header>
  )
}
