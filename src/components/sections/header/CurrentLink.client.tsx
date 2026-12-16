'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { createContext, use, type ReactNode } from 'react'

import { withoutTrailingSlash } from '@/brands'
import Link from '@/components/ui/Link.client'

import { type NavSection, sectionOfHref, sectionOfPath, useDeclaredNavSection } from './nav-section.client'
import { newTabProps } from './new-tab'

// The proxy rewrites `/{path}` to `/sites/{brand}/{path}`. Strip the internal prefix in case
// the router reports the rewritten path, so server and client agree on the public one.
const INTERNAL_PREFIX = /^\/sites\/[^/]+(?=\/|$)/

/**
 * True when `href` is the current section: the same path or a path below it, or, for a link to a ClearView listing,
 * a page of that listing's section (`declared` is the section an /events/{slug} page declared). Home and absolute URLs
 * never match.
 */
export function isCurrentPath(pathname: string, href: string, declared: NavSection | null = null): boolean {
  if (!href.startsWith('/') || href === '/') {
    return false
  }

  // Compared without trailing slashes: ClearView's addresses end in one (brandPath), its links too.
  const target = withoutTrailingSlash(href)
  const path = withoutTrailingSlash(pathname.replace(INTERNAL_PREFIX, '') || '/')

  if (path === target || path.startsWith(`${target}/`)) {
    return true
  }

  const section = sectionOfHref(target)

  return section !== null && (sectionOfPath(path) ?? declared) === section
}

/**
 * The one link of a menu that is current. A link matches when its path matches (isCurrentPath) and every query
 * parameter it carries is in the page's URL; of several matches the one with the most parameters wins, so on
 * `/categories?category=news` a News link to that address is current and a Categories link to `/categories` is not.
 * The first link wins a tie. Null when none matches.
 */
export function currentHref(
  pathname: string,
  search: URLSearchParams,
  hrefs: readonly string[],
  declared: NavSection | null = null,
): string | null {
  let best: { href: string; score: number } | null = null

  for (const href of hrefs) {
    const [path, query = ''] = href.split('#')[0].split('?')

    if (!isCurrentPath(pathname, path, declared)) {
      continue
    }

    const params = [...new URLSearchParams(query)]

    if (!params.every(([key, value]) => search.getAll(key).includes(value))) {
      continue
    }

    if (!best || params.length > best.score) {
      best = { href, score: params.length }
    }
  }

  return best?.href ?? null
}

// The current href of the menu the links sit in; undefined outside a CurrentHrefScope.
const CurrentHrefContext = createContext<string | null | undefined>(undefined)

/**
 * Picks the current link among a menu's hrefs (currentHref), so at most one CurrentLink inside is marked. Reads the
 * search params, so it renders inside a Suspense boundary.
 */
export function CurrentHrefScope({ hrefs, children }: { hrefs: readonly string[]; children: ReactNode }) {
  const pathname = usePathname()
  const search = useSearchParams()
  const declared = useDeclaredNavSection()

  return (
    <CurrentHrefContext value={currentHref(pathname, new URLSearchParams(search.toString()), hrefs, declared)}>
      {children}
    </CurrentHrefContext>
  )
}

/**
 * A nav link that marks itself with `aria-current="page"` while its section is open; inside a CurrentHrefScope, only
 * when it is the scope's current link.
 * Style the state with the `current:` variant. Reads the pathname, so it renders inside a
 * Suspense boundary whose fallback is the same link without the state.
 */
export function CurrentLink({
  href,
  newTab,
  className,
  children,
}: {
  href: string
  newTab?: boolean
  className?: string
  children: ReactNode
}) {
  const pathname = usePathname()
  const declared = useDeclaredNavSection()
  const scoped = use(CurrentHrefContext)
  const current = scoped === undefined ? isCurrentPath(pathname, href, declared) : scoped === href

  return (
    <Link
      href={href}
      {...newTabProps(newTab)}
      aria-current={current ? 'page' : undefined}
      className={className}
    >
      {children}
    </Link>
  )
}
