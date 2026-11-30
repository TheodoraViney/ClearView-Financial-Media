import type { FooterLogo as FooterLogoProps } from './types'

/** The brand logo in the footer, not a link (as the masters). Width per brand and breakpoint from `--footer-logo`; alt is the brand title. */
export function FooterLogo({ logo }: { logo: FooterLogoProps | null }) {
  if (!logo) {
    return null
  }

  return (
    // An SVG from the CMS, served as is: next/image would need dangerouslyAllowSVG for it. Lazy: at the foot of the
    // page it is never the LCP, and without it React preloads every eager <img> in the head next to the hero.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logo.src}
      width={logo.width}
      height={logo.height}
      alt={logo.alt}
      loading="lazy"
      decoding="async"
      className="block h-auto w-footer-logo max-w-full"
    />
  )
}
