import { cacheLife } from 'next/cache'
import { cookies, draftMode } from 'next/headers'
import type { ClientReturn, QueryParams } from '@sanity/client'
import {
  defineLive,
  resolvePerspectiveFromCookies,
  resolveVariantFromCookies,
  type LivePerspective,
  type StrictDefinedFetchType,
} from 'next-sanity/live'

import { ukToday } from '@/lib/dates'

import { client } from './client'

const serverToken = process.env.SANITY_API_READ_TOKEN
// Sent to draft-mode browsers for live draft updates, so it is a separate Viewer token that can be revoked without
// touching the server's read token. Falls back to the read token until it is set.
const browserToken = process.env.SANITY_API_BROWSER_TOKEN || serverToken

export const { sanityFetch, SanityLive } = defineLive({
  client,
  browserToken,
  serverToken,
  strict: true,
})

type FetchOptions = Parameters<typeof sanityFetch>[0]

// sanityFetch calls cacheTag/cacheLife internally but creates no boundary, so this is the app's boundary for content
// (cachedSanityByTime below is the time-based exception) and callers must not add their own.
// `use cache: remote`: one copy for every server instance. Plain `use cache` is per-instance memory, so every cold
// instance re-read Sanity for per-request renders such as the archive pages.
async function remoteSanityFetch(options: FetchOptions) {
  'use cache: remote'
  return sanityFetch(options)
}

// The cache key is the serialised options, property order and explicit `undefined` included. Callers spread
// `{ perspective, stega }` or pass `variant: undefined`, so the options are rebuilt in one order without undefined
// values first; otherwise metadata and page would store the same query twice. Lists every option sanityFetch takes.
export const cachedSanity: StrictDefinedFetchType = (options: FetchOptions) => {
  const { query, params, perspective, variant, stega, tags } = options

  return remoteSanityFetch({
    query,
    ...(params === undefined ? {} : { params }),
    perspective,
    ...(variant === undefined ? {} : { variant }),
    stega,
    ...(tags === undefined ? {} : { tags }),
  })
}

/**
 * Published content refreshed by time (`hours` or `days`) instead of by publishes: the client is called directly, so
 * the entry carries no Sanity sync tags and a publish does not expire it. Only for parts where that delay is agreed,
 * such as Most read's auto source. Published only; draft mode goes through cachedSanity.
 */
export async function cachedSanityByTime<const Q extends string>(
  query: Q,
  params: QueryParams,
  profile: 'hours' | 'days',
): Promise<ClientReturn<Q, unknown>> {
  'use cache: remote'
  if (profile === 'hours') cacheLife('hours')
  else cacheLife('days')
  return client.fetch(query, params, { perspective: 'published', useCdn: true, stega: false })
}

/**
 * For type-wide queries (a filter over every document of a type), whose sync tags expire on any publish of that type.
 * Published reads are kept for hours with no tags (cachedSanityByTime); draft mode keeps the live path so editors see
 * changes.
 */
export const cachedSanityTypeWide: StrictDefinedFetchType = async (options) => {
  if (options.perspective !== 'published' || options.stega) {
    return cachedSanity(options)
  }

  const data = await cachedSanityByTime(options.query, (await options.params) ?? {}, 'hours')

  return { data, sourceMap: null, tags: [] }
}

/**
 * Today's UK date for date-filtered queries (`$today`), e.g. the highlights fill.
 *
 * A param rather than now() in GROQ, so it joins cachedSanity's cache key and the result changes once a day.
 * `new Date()` cannot run uncached in a prerendered page, so it sits in its own boundary. The `hours` profile
 * caps the prerendered page at an hourly revalidate (365 days otherwise), so the date rolls over within the
 * hour after UK midnight while sync-tag expiry keeps handling content changes as before.
 */
export async function cachedUkToday(): Promise<string> {
  'use cache'
  cacheLife('hours')
  return ukToday()
}

/**
 * The current time as an ISO string, for relative dates ("2 hours ago") in server-rendered HTML.
 * Same hourly boundary as cachedUkToday, so the text is at most about an hour behind; `RelativeTime` corrects it in the browser.
 */
export async function cachedNow(): Promise<string> {
  'use cache'
  cacheLife('hours')
  return new Date().toISOString()
}

export interface DynamicFetchOptions {
  perspective: LivePerspective
  variant?: string
  stega: boolean
}

export async function getDynamicFetchOptions(): Promise<DynamicFetchOptions> {
  const { isEnabled: isDraftMode } = await draftMode()
  if (!isDraftMode) {
    return { perspective: 'published', stega: false }
  }

  const jar = await cookies()
  const perspective = await resolvePerspectiveFromCookies({ cookies: jar })
  const variant = await resolveVariantFromCookies({ cookies: jar })
  return { perspective: perspective ?? 'drafts', variant, stega: true }
}
