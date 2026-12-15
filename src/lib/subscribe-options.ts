import 'server-only'

import { cacheLife } from 'next/cache'

import { listAttributeOptions } from './brevo'
import { SUBSCRIBE_OPTION_ATTRIBUTES } from './subscribe'

/**
 * The pop-up's Country and Industry lists, straight from Brevo's COUNTRY and INDUSTRY_TYPE options: each option's
 * text is both what readers see and the value the contact gets. Countries A–Z; industries in Brevo's order, Other
 * last. An empty list hides its field.
 */
export type SubscribeOptions = { countries: string[]; industries: string[] }

export const NO_OPTIONS: SubscribeOptions = { countries: [], industries: [] }

const byText = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base' })

const isOther = (value: string) => value.trim().toLowerCase() === 'other'

/** How long a page render waits for Brevo before it renders without the two fields. */
const PAGE_TIMEOUT_MS = 3_000

async function readSubscribeOptions(timeoutMs?: number): Promise<SubscribeOptions> {
  const options = await listAttributeOptions(Object.values(SUBSCRIBE_OPTION_ATTRIBUTES), { timeoutMs })

  return orderSubscribeOptions({
    countries: options[SUBSCRIBE_OPTION_ATTRIBUTES.country] ?? [],
    industries: options[SUBSCRIBE_OPTION_ATTRIBUTES.industry] ?? [],
  })
}

const failureMessage = (error: unknown) => (error instanceof Error ? error.message : error)

/** Brevo is read once a day: the two attributes rarely change, and a new option shows within a day. */
const OPTIONS_LIFE = { stale: 5 * 60, revalidate: 24 * 60 * 60, expire: 30 * 24 * 60 * 60 }

let pageRead: Promise<SubscribeOptions> | null = null

/**
 * One Brevo read per server instance at a time. When the shared entry goes stale, every concurrent render refills it;
 * without this, a slow Brevo under crawler traffic gets one request per render.
 * Only the cached function below uses it, so no request-scoped promise is shared into a cache scope.
 */
function readSubscribeOptionsOnce(): Promise<SubscribeOptions> {
  pageRead ??= readSubscribeOptions(PAGE_TIMEOUT_MS).finally(() => {
    pageRead = null
  })

  return pageRead
}

/**
 * One copy for every server instance (`use cache: remote`), refreshed daily, so launch traffic and cold instances do
 * not each ask Brevo. A failure is caught here, inside the cache: an error thrown from a cached function fails the page
 * render even when the caller catches it. The empty lists are then kept for 10 minutes, so a slow or rate-limiting
 * Brevo is not asked again on every render.
 */
async function cachedSubscribeOptions(): Promise<SubscribeOptions> {
  'use cache: remote'

  try {
    const options = await readSubscribeOptionsOnce()

    cacheLife(OPTIONS_LIFE)

    return options
  } catch (error) {
    console.error('[subscribe] reading the Country and Industry options from Brevo failed:', failureMessage(error))
    cacheLife({ revalidate: 10 * 60, expire: 60 * 60 })

    return NO_OPTIONS
  }
}

/** Countries A–Z; industries in Brevo's order with Other last. */
export function orderSubscribeOptions({ countries, industries }: SubscribeOptions): SubscribeOptions {
  return {
    countries: [...countries].sort(byText),
    industries: [...industries.filter((value) => !isOther(value)), ...industries.filter(isOther)],
  }
}

/** The Country and Industry lists for a page, or empty lists when Brevo cannot be read: the fields are hidden. */
export function subscribeOptions(): Promise<SubscribeOptions> {
  return cachedSubscribeOptions()
}

/**
 * The lists a signup is checked against. When the shared copy is empty, Brevo is read once more, directly and with the
 * normal timeout: a page rendered before a failed read may have shown the fields, and its country or industry must
 * not be refused as unknown. Empty lists when Brevo still cannot be read.
 */
export async function signupOptions(): Promise<SubscribeOptions> {
  const cached = await cachedSubscribeOptions()

  if (cached.countries.length > 0 || cached.industries.length > 0) {
    return cached
  }

  try {
    return await readSubscribeOptions()
  } catch (error) {
    console.error('[subscribe] reading the Country and Industry options from Brevo failed:', failureMessage(error))

    return NO_OPTIONS
  }
}
