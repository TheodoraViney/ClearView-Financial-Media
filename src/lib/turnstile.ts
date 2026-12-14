/**
 * Cloudflare Turnstile, the browser half, with two invisible widgets:
 *
 * - The forms (the subscribe pop-up and the enquiry forms): a token is asked for at each submit and sent with it in a
 *   request header, which the routes check in src/lib/turnstile-server.ts. Without `NEXT_PUBLIC_TURNSTILE_SITE_KEY` no
 *   token is sent.
 * - Search pre-clearance (preclearSearch): Cloudflare puts a Managed Challenge in front of `/search` against scrapers.
 *   A widget with pre-clearance, passed in the background, sets the same `cf_clearance` cookie a solved challenge does,
 *   so a reader who searches from the header or stays on the results page never sees the challenge screen. Its token
 *   is not used. Without `NEXT_PUBLIC_TURNSTILE_SEARCH_SITE_KEY` nothing runs.
 */

/** The request header that carries the token to `POST /api/subscribe` and `POST /api/enquiry`. */
export const TURNSTILE_HEADER = 'x-turnstile-token'

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()

const SEARCH_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SEARCH_SITE_KEY?.trim()

/** The zones' Challenge Passage is 5 minutes, which a pre-clearance lasts too; it is renewed a minute early. */
export const SEARCH_CLEARANCE_MS = 4 * 60_000

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

// A challenge that has not answered by then is given up: the route refuses the submit, or search goes on uncleared.
const TOKEN_TIMEOUT_MS = 15_000

type Turnstile = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string
      callback: (token: string) => void
      'error-callback': () => void
      'timeout-callback': () => void
    },
  ) => string
  remove: (widgetId: string) => void
}

let script: Promise<Turnstile | null> | undefined

function loadTurnstile(): Promise<Turnstile | null> {
  script ??= new Promise((resolve) => {
    const element = document.createElement('script')

    element.src = SCRIPT_SRC
    element.async = true
    // Needed to send a form or reach search at all, so it loads whatever the cookie choice.
    element.dataset.cookieyes = 'cookieyes-necessary'
    element.onload = () => resolve((window as Window & { turnstile?: Turnstile }).turnstile ?? null)
    element.onerror = () => {
      // A failed load is tried again at the next call.
      script = undefined
      element.remove()
      resolve(null)
    }
    document.head.appendChild(element)
  })

  return script
}

/** The headers to add to a form request: the token of a fresh challenge, or none when Turnstile is off or failed. */
export async function turnstileHeaders(): Promise<Record<string, string>> {
  const token = SITE_KEY ? await runChallenge(SITE_KEY) : null

  return token ? { [TURNSTILE_HEADER]: token } : {}
}

let clearance: { at: number; settled: boolean; promise: Promise<void> } | undefined

/**
 * Passes the search pre-clearance widget in the background, at most once per SEARCH_CLEARANCE_MS. Resolves once it has
 * answered, passed or not; a failed run is tried again at the next call.
 */
export function preclearSearch(): Promise<void> {
  if (!SEARCH_SITE_KEY) {
    return Promise.resolve()
  }

  if (clearance && Date.now() - clearance.at < SEARCH_CLEARANCE_MS) {
    return clearance.promise
  }

  const current = { at: Date.now(), settled: false, promise: Promise.resolve() }

  current.promise = runChallenge(SEARCH_SITE_KEY).then((token) => {
    current.settled = true

    if (!token && clearance === current) {
      clearance = undefined
    }
  })
  clearance = current

  return current.promise
}

/** True when search need not wait: no pre-clearance configured, or a recent one has answered. */
export function searchClearanceSettled(): boolean {
  return !SEARCH_SITE_KEY || (!!clearance?.settled && Date.now() - clearance.at < SEARCH_CLEARANCE_MS)
}

/** One invisible challenge: its token, or null when the script or the challenge failed. */
async function runChallenge(siteKey: string): Promise<string | null> {
  const turnstile = await loadTurnstile()

  if (!turnstile) {
    return null
  }

  // The invisible widget draws nothing; its frame only needs a place in the document while the challenge runs.
  const container = document.createElement('div')
  let widgetId: string | undefined

  document.body.appendChild(container)

  const token = await new Promise<string | null>((resolve) => {
    const timer = window.setTimeout(() => resolve(null), TOKEN_TIMEOUT_MS)
    const settle = (value: string | null) => {
      window.clearTimeout(timer)
      resolve(value)
    }

    try {
      widgetId = turnstile.render(container, {
        sitekey: siteKey,
        callback: (value) => settle(value),
        'error-callback': () => settle(null),
        'timeout-callback': () => settle(null),
      })
    } catch {
      settle(null)
    }
  })

  // A token is single-use, so the widget goes once it has answered; the next call runs a new challenge.
  if (widgetId) {
    turnstile.remove(widgetId)
  }

  container.remove()

  return token
}
