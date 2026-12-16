'use client'

import { buttonClasses } from '@/components/ui/Button'

/**
 * An archive article whose record could not be read (the archive Worker reset the connection or did not answer twice,
 * src/lib/archive.ts). The status is already 200, as the shell streamed first, so the brand's header and footer stay,
 * the page says it is temporary, and `noindex` keeps crawlers from indexing it. Retry renders the article again.
 * Fixed copy: an error boundary is a client component and cannot read Sanity.
 */
export default function ArchiveArticleError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main
      aria-labelledby="error-title"
      className="flex flex-auto flex-col items-center justify-center px-side py-16 md:py-24"
    >
      <meta name="robots" content="noindex" />
      <div className="flex w-full max-w-140 flex-col items-center text-center">
        <h1 id="error-title" className="text-heading-section font-medium text-balance">
          This article is temporarily unavailable
        </h1>
        <p className="mt-4 max-w-110 text-base leading-copy text-pretty text-grey">
          We couldn’t load it just now. Please try again in a moment.
        </p>
        <div className="mt-8 flex justify-center">
          <button type="button" onClick={() => retry()} className={buttonClasses({ size: 'compact', padding: 'wide' })}>
            Try again
          </button>
        </div>
      </div>
    </main>
  )
}
