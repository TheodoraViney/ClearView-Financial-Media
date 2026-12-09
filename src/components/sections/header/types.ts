import type { BrandKey } from '@/brands'

export type HeaderLogo = { src: string; width: number; height: number; alt: string }

/** `newTab`: the editor ticked "Open in a new tab" on the link. */
export type HeaderLink = { key: string; label: string; href: string; newTab?: boolean }

export type HeaderItem =
  | ({ kind: 'link' } & HeaderLink)
  | { kind: 'group'; key: string; label: string; links: HeaderLink[] }

/** Another site of the group in the brand switcher: its logo and bare domain, linking to its home page. */
export type HeaderBrand = { key: BrandKey; href: string; domain: string | null; logo: HeaderLogo }

export type HeaderProps = {
  logo: HeaderLogo | null
  homeHref: string
  items: HeaderItem[]
  searchPlaceholder: string
  searchLabels: SearchLabels
}

/** Visible copy of the search suggestions popup: one heading per section, and the empty state. */
export type SearchLabels = {
  posts: string
  events: string
  awards: string
  resources: string
  empty: string
}
