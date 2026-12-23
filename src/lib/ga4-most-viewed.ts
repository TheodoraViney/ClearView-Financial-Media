import 'server-only'

import { createSign } from 'node:crypto'

import { cacheLife } from 'next/cache'

import { BRANDS, type EditorialBrandKey } from '@/brands'

/**
 * Most read's measured source: the post slugs with the most page views over the last 30 days, from the GA4 Data API
 * on the cross-brand Network property. Plain fetch and a service account (GA4_SERVICE_ACCOUNT_KEY, its JSON key on one
 * line) with the read-only Analytics scope. Without the key (local dev, previews) no request is made and the list is
 * empty, so Most read fills with the latest posts as before.
 *
 * Brands are told apart by `hostName`, matched against each brand's production host and its apex. GA collects it on
 * every page view, it needs nothing from our tagging, and it leaves staging and preview traffic out.
 */
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const SCOPE = 'https://www.googleapis.com/auth/analytics.readonly'
// A slow GA must never stall a page: past this the request aborts and Most read falls back to the latest posts.
const TIMEOUT_MS = 4_000
const ROW_LIMIT = 100
const PROPERTY_ID = process.env.GA4_NETWORK_PROPERTY_ID?.trim() || '565701135'

type ServiceAccountKey = { client_email: string; private_key: string }

/** The service account key, or null when the variable is unset. Throws on a value that is not the JSON key. */
function serviceAccountKey(): ServiceAccountKey | null {
  const raw = process.env.GA4_SERVICE_ACCOUNT_KEY?.trim()

  if (!raw) {
    return null
  }

  const key = JSON.parse(raw) as Partial<ServiceAccountKey>

  if (typeof key.client_email !== 'string' || typeof key.private_key !== 'string') {
    throw new Error('GA4_SERVICE_ACCOUNT_KEY is not a service account JSON key')
  }

  return { client_email: key.client_email, private_key: key.private_key }
}

let cachedToken: { value: string; expiresAt: number } | null = null

/** An access token from the service account's signed JWT (RFC 7523), reused until a minute before it expires. */
async function accessToken(key: ServiceAccountKey): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value
  }

  const now = Math.floor(Date.now() / 1000)
  const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url')
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
    iss: key.client_email,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  })}`
  const signature = createSign('RSA-SHA256').update(unsigned).sign(key.private_key).toString('base64url')

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const body = (await response.json().catch(() => ({}))) as {
    access_token?: string
    expires_in?: number
    error_description?: string
  }

  if (!response.ok || !body.access_token) {
    throw new Error(`token ${response.status}: ${body.error_description ?? 'Google refused the service account key'}`)
  }

  cachedToken = { value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 }

  return cachedToken.value
}

/** The production host and its apex, which redirects to it but may still record a view. */
const hostsOf = (brand: EditorialBrandKey) => {
  const { host } = BRANDS[brand]

  return [host, host.replace(/^www\./, '')]
}

/** The post slug of a `/posts/{slug}` path, or null for any other path. Query, hash and trailing slash are ignored. */
export function postSlugFromPath(path: string): string | null {
  const match = /^\/posts\/([^/?#]+)\/?(?:[?#].*)?$/.exec(path.trim())

  if (!match) {
    return null
  }

  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}

type ReportRow = { dimensionValues?: Array<{ value?: string }>; metricValues?: Array<{ value?: string }> }

/** Slugs by page views on these hosts over the last 30 days, most viewed first. Throws on any failure. */
async function runMostViewedReport(key: ServiceAccountKey, hosts: string[]): Promise<string[]> {
  const response = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${PROPERTY_ID}:runReport`, {
    method: 'POST',
    headers: { authorization: `Bearer ${await accessToken(key)}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      dateRanges: [{ startDate: '30daysAgo', endDate: 'today' }],
      dimensions: [{ name: 'pagePath' }, { name: 'hostName' }],
      metrics: [{ name: 'screenPageViews' }],
      dimensionFilter: {
        andGroup: {
          expressions: [
            { filter: { fieldName: 'hostName', inListFilter: { values: hosts } } },
            { filter: { fieldName: 'pagePath', stringFilter: { matchType: 'BEGINS_WITH', value: '/posts/' } } },
          ],
        },
      },
      orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
      limit: ROW_LIMIT,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const body = (await response.json().catch(() => ({}))) as { rows?: ReportRow[]; error?: { message?: string } }

  if (!response.ok) {
    throw new Error(`runReport ${response.status}: ${body.error?.message ?? 'no message'}`)
  }

  // A path can come back once per host (www and apex), so views are summed per slug before ranking.
  const views = new Map<string, number>()

  for (const row of body.rows ?? []) {
    const slug = postSlugFromPath(row.dimensionValues?.[0]?.value ?? '')
    const count = Number(row.metricValues?.[0]?.value ?? 0)

    if (slug && Number.isFinite(count)) {
      views.set(slug, (views.get(slug) ?? 0) + count)
    }
  }

  return [...views].sort((a, b) => b[1] - a[1]).map(([slug]) => slug)
}

/** GA's ranking, and whether GA could not be read (the ranking is then empty). */
export type MostViewedRanking = { slugs: string[]; failed: boolean }

/**
 * One copy for every server instance (`use cache: remote`), kept for a day per brand set like the Most read lists it
 * feeds (src/sanity/most-read.ts), so cold instances do not each spend GA quota. A failure is caught here, inside the cache:
 * an error thrown from a `'use cache'` function fails the page render even when the caller catches it. The empty list
 * is then cached for 15 minutes, so a spent GA quota (429) is not asked again on every render. `failed` lets an entry
 * built from this one (src/sanity/most-read-cache.ts) live as briefly.
 */
async function cachedMostViewedRanking(brands: EditorialBrandKey[]): Promise<MostViewedRanking> {
  'use cache: remote'

  try {
    const key = serviceAccountKey()
    const slugs = key ? await runMostViewedReport(key, brands.flatMap(hostsOf)) : []

    cacheLife('days')

    return { slugs, failed: false }
  } catch (error) {
    console.warn('[most-read] reading page views from GA4 failed:', error instanceof Error ? error.message : error)
    cacheLife({ revalidate: 15 * 60, expire: 60 * 60 })

    return { slugs: [], failed: true }
  }
}

/**
 * The most viewed post slugs of these publications over the last 30 days, most viewed first. Empty when the key is
 * not set or GA cannot be read (`failed`); the caller then fills with the latest posts.
 */
export async function mostViewedRanking(brands: EditorialBrandKey[]): Promise<MostViewedRanking> {
  if (!process.env.GA4_SERVICE_ACCOUNT_KEY?.trim()) {
    return { slugs: [], failed: false }
  }

  return cachedMostViewedRanking([...brands].sort())
}

const previewSlugs = new Map<string, { slugs: Promise<string[]>; expiresAt: number }>()

/**
 * mostViewedRanking's slugs for draft mode. Draft mode runs every `'use cache'` function afresh, so each preview render would
 * ask GA again and spend the quota readers rely on. Previews share one copy per server instance instead, kept a day
 * like the readers' copy, or 15 minutes after a failure.
 */
export function previewMostViewedSlugs(brands: EditorialBrandKey[]): Promise<string[]> {
  if (!process.env.GA4_SERVICE_ACCOUNT_KEY?.trim()) {
    return Promise.resolve([])
  }

  const sorted = [...brands].sort()
  const id = sorted.join(',')
  const memo = previewSlugs.get(id)

  if (memo && memo.expiresAt > Date.now()) {
    return memo.slugs
  }

  // Stored before it settles, so renders in the meantime share the one request.
  const entry = { slugs: Promise.resolve<string[]>([]), expiresAt: Infinity }

  entry.slugs = (async () => {
    try {
      const key = serviceAccountKey()
      const slugs = key ? await runMostViewedReport(key, sorted.flatMap(hostsOf)) : []

      entry.expiresAt = Date.now() + 24 * 60 * 60 * 1000

      return slugs
    } catch (error) {
      console.warn('[most-read] reading page views from GA4 failed:', error instanceof Error ? error.message : error)
      entry.expiresAt = Date.now() + 15 * 60 * 1000

      return []
    }
  })()
  previewSlugs.set(id, entry)

  return entry.slugs
}
