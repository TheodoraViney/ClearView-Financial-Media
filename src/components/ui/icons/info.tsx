import type { SVGProps } from 'react'

// 20px artwork, drawn at 24 by the caller (archive note).
export function InfoIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={20} height={20} viewBox="0 0 20 20" fill="none" {...props}>
      <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth={1.5} />
      <path d="M10 9v5" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />
      <circle cx="10" cy="6.25" r="1" fill="currentColor" />
    </svg>
  )
}
