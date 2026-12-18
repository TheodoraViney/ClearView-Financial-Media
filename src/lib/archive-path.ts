/**
 * Canonical path of an archived article. The id identifies it; the slug is cosmetic. In a file of its own, free of
 * imports, so the legacy redirect resolver (`legacy-resolve.ts`) loads it in any runtime; `archive.ts` exports it too.
 */
export function archiveArticlePath(record: { id: number; slug: string }): string {
  return `/archive/${record.id}/${encodeURIComponent(record.slug)}`
}
