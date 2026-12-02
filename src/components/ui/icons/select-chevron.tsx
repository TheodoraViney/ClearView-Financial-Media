import type { SVGProps } from 'react'

// The 16px down arrow of a native `Select` and of ExpandableText's Read more (technology-demo-card).
export function SelectChevronIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path
        d="M4 6L8 10L12 6"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
