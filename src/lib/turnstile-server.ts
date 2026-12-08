import 'server-only'

import type { NextRequest } from 'next/server'

import { TURNSTILE_HEADER } from './turnstile'

/**
 * Cloudflare Turnstile on the site's forms: the server half, the bot check of `POST /api/subscribe` and
 * `POST /api/enquiry`. The browser sends a token with each submit (src/lib/turnstile.ts); Cloudflare says whether it
 * is good. Without `TURNSTILE_SECRET_KEY` nothing is checked in development; on staging and production every submit
 * is refused instead, so a lost secret cannot silently switch the check off.
 */

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

const TIMEOUT_MS = 5_000

// A token is far shorter; anything longer is not one.
const MAX_TOKEN_LENGTH = 2048

const SECRET_REQUIRED = ['production', 'staging'].includes(process.env.NEXT_PUBLIC_SITE_ENV ?? '')

/**
 * False when the request carries no token or Cloudflare refuses it, or when the secret is missing on staging or
 * production. When Cloudflare cannot be reached or answers with an error of its own, the submit is let through: the
 * caller cannot cause that, and the firewall rate limit still applies, so an outage there does not close the forms.
 */
export async function passesTurnstile(request: NextRequest): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim()

  if (!secret) {
    if (SECRET_REQUIRED) {
      console.error('turnstile: TURNSTILE_SECRET_KEY is not set, submit refused')

      return false
    }

    return true
  }

  const token = request.headers.get(TURNSTILE_HEADER)

  if (!token || token.length > MAX_TOKEN_LENGTH) {
    return false
  }

  try {
    const response = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret, response: token }),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })

    if (!response.ok) {
      console.warn(`turnstile: siteverify answered ${response.status}, submit let through`)

      return true
    }

    const answer = (await response.json()) as { success?: unknown }

    return answer.success === true
  } catch (error) {
    console.warn('turnstile: siteverify unreachable, submit let through', error instanceof Error ? error.name : '')

    return true
  }
}
