import { createHash, timingSafeEqual } from 'node:crypto'

import type { NextRequest } from 'next/server'

import { expireSyncTags } from '@/sanity/sync-tags'

/**
 * POST /api/revalidate-tags, called by the Sanity Function in functions/invalidate-tags each time published content
 * changes. The body is `{ "tags": ["s1:6yosfQ", ...] }`, the event's sync tags as Sanity sends them; the request
 * carries `Authorization: Bearer {SANITY_REVALIDATE_SECRET}`.
 *
 * It expires the cache entries that carry those tags. On Production it is the only expiry path for published content:
 * readers' browsers open no Sanity Live connection there (src/app/sites/[brand]/layout.tsx). It reads nothing from Sanity: a forged call can at most expire entries,
 * and without the secret it does nothing. One deployment serves every brand and the cache is shared, so any brand host
 * works as the target.
 */

// A Sanity sync tag: a short prefix and an opaque base64 id, e.g. `s1:6yosfQ`, `s1:N6/upQ`, `s1:vC+yZQ`. Accepted with
// or without the `sanity:` prefix that sanityFetch puts on the cache tags. The tag only reaches revalidateTag.
const SYNC_TAG = /^s\d+:[A-Za-z0-9+/=_-]{1,64}$/
// An event names the documents it changed; a bulk publish can name many. Anything larger is not a Sanity event.
const MAX_TAGS = 1000

const digest = (value: string) => createHash('sha256').update(value).digest()

function isAuthorized(request: NextRequest, secret: string): boolean {
  const header = request.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''

  // Compared as fixed-length digests, so the time taken says nothing about the secret.
  return token !== '' && timingSafeEqual(digest(token), digest(secret))
}

function parseSyncTags(body: unknown): string[] | null {
  const tags = (body as { tags?: unknown } | null)?.tags

  if (!Array.isArray(tags) || tags.length === 0 || tags.length > MAX_TAGS) {
    return null
  }

  const names = tags.map((tag) => (typeof tag === 'string' ? tag.replace(/^sanity:/, '') : ''))

  return names.every((name) => SYNC_TAG.test(name)) ? names.map((name) => `sanity:${name}`) : null
}

export async function POST(request: NextRequest) {
  const secret = process.env.SANITY_REVALIDATE_SECRET

  if (!secret) {
    console.error('[revalidate-tags] SANITY_REVALIDATE_SECRET is not set')
    return Response.json({ ok: false, error: 'Not configured.' }, { status: 500 })
  }

  if (!isAuthorized(request, secret)) {
    return Response.json({ ok: false, error: 'Unauthorized.' }, { status: 401 })
  }

  const tags = parseSyncTags(await request.json().catch(() => null))

  if (!tags) {
    return Response.json({ ok: false, error: 'Expected { "tags": [sync tags] }.' }, { status: 400 })
  }

  const expired = expireSyncTags(tags)
  console.log(`<Sanity Function /> revalidated tags: ${expired.join(', ')}`)

  return Response.json({ ok: true, revalidated: expired.length })
}
