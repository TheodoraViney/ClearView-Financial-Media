import { draftMode } from 'next/headers'
import { connection } from 'next/server'

import { NOT_FOUND_PAGE_ID } from '@/brands'
import { cachedSanity, getDynamicFetchOptions } from '@/sanity/live'
import { NOT_FOUND_PAGE_QUERY } from '@/sanity/queries'

const HEADERS = { 'Cache-Control': 'private, no-store' }

/**
 * GET /api/not-found-copy, the "404 page" document's texts as the editor's perspective sees them, for the draft-mode
 * not-found page (src/components/ui/DraftNotFound.client.tsx). Draft mode only: a 404 for everyone else, who get the
 * texts in the page itself.
 *
 * The same answer on every host: the one document serves all four brands, so nothing here depends on the brand. The
 * strings keep their stega, so the texts stay click-to-edit in Presentation. Never stored: it holds draft content.
 */
export async function GET() {
  // Answered per request: without this the build prerenders the 404 below as the route's one static answer.
  await connection()

  const { isEnabled: isDraftMode } = await draftMode()

  if (!isDraftMode) {
    return new Response(null, { status: 404, headers: HEADERS })
  }

  const { data } = await cachedSanity({
    query: NOT_FOUND_PAGE_QUERY,
    params: { id: NOT_FOUND_PAGE_ID },
    ...(await getDynamicFetchOptions()),
  })

  return Response.json(
    { title: data?.title ?? null, description: data?.description ?? null, buttonLabel: data?.buttonLabel ?? null },
    { headers: HEADERS },
  )
}
