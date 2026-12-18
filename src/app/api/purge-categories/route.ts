import { after, type NextRequest } from 'next/server'
import { parseBody } from 'next-sanity/webhook'

import { editorialBrandsOf, expireCategoriesLists, purgeCategoriesPages } from '@/lib/categories-edge-purge'

/**
 * POST /api/purge-categories, called by a Sanity webhook when a published post is created, updated or deleted
 * (unpublished included). The webhook sends `{ "_id", "brands", "before", "after" }`, the post's brand keys now,
 * before the change and after it, and signs the body with CATEGORIES_PURGE_WEBHOOK_SECRET.
 *
 * It shows the change on the Categories pages of those brands and of no other: their list tag is expired and
 * Cloudflare's copies are purged (src/lib/categories-edge-purge.ts). A brand unticked on the post is in `before`, so
 * the post leaves that brand's list too. It reads nothing from Sanity. A forged call can at most purge these pages,
 * and without the secret it does nothing. One deployment serves every brand, so any brand host works as the target.
 *
 * The answer goes out at once and the purges run after it: Sanity waits 30 seconds for a webhook and sends one at a
 * time. A delivery that fails is retried twice by Sanity, then dropped; the pages then follow within the hour.
 */

// The second round runs SECOND_ROUND_MS (60 s) after the first, then up to three purge requests.
export const maxDuration = 90

type Payload = { _id?: unknown; brands?: unknown; before?: unknown; after?: unknown }

export async function POST(request: NextRequest) {
  const secret = process.env.CATEGORIES_PURGE_WEBHOOK_SECRET

  if (!secret) {
    console.error('[purge-categories] CATEGORIES_PURGE_WEBHOOK_SECRET is not set')
    return Response.json({ ok: false, error: 'Not configured.' }, { status: 500 })
  }

  const { isValidSignature, body } = await parseBody<Payload>(request, secret)

  // 401 is not retried by Sanity, which is right for a body that will never verify.
  if (!isValidSignature) {
    return Response.json({ ok: false, error: 'Invalid signature.' }, { status: 401 })
  }

  const brands = editorialBrandsOf(body?.brands, body?.before, body?.after)

  // A post on no editorial brand is in no list.
  if (brands.length === 0) {
    return Response.json({ ok: true, brands })
  }

  expireCategoriesLists(brands)
  after(() => purgeCategoriesPages(brands))

  return Response.json({ ok: true, brands })
}
