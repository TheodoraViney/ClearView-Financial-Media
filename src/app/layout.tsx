import type { Metadata } from 'next'
import { Onest } from 'next/font/google'
import { preconnect } from 'react-dom'

import './globals.css'

const onest = Onest({
  variable: '--font-onest',
  subsets: ['latin'],
})

// Neutral fallback only: src/app/sites/[brand]/layout.tsx sets every brand page's metadata from Brand settings.
export const metadata: Metadata = {
  title: 'WealthBriefing Group',
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  // Every content image, the LCP image of most pages among them, comes from the Sanity image CDN.
  preconnect('https://cdn.sanity.io')

  return (
    <html
      lang="en-GB"
      className={`${onest.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
      </body>
    </html>
  )
}
