/**
 * Draft mode only: the page's Suspense fallback while the draft content loads, so the header and footer do not sit
 * against each other with nothing between them. Fills the free height of the brand shell, which pushes the footer down.
 * Editor-only tooling, so the text stays in code rather than in the CMS.
 */
export function PreviewLoading() {
  return (
    <main className="flex min-h-[60vh] flex-1 items-center justify-center px-6 py-16" aria-busy="true">
      <div role="status" className="flex flex-col items-center gap-4 text-grey">
        <span
          aria-hidden="true"
          className="size-8 animate-spin rounded-full border-2 border-border border-t-accent motion-reduce:animate-none"
        />
        <span className="text-sm">Loading preview…</span>
      </div>
    </main>
  )
}
