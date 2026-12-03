/**
 * Cloudflare Turnstile on the site's forms (the subscribe pop-up and the enquiry forms): the browser half. The widget
 * is the invisible kind, so nothing shows; a token is asked for at each submit and sent with it in a request header,
 * which the routes check in src/lib/turnstile-server.ts. Without `NEXT_PUBLIC_TURNSTILE_SITE_KEY` no script loads and
 * no token is sent.
 */

/** The request header that carries the token to `POST /api/subscribe` and `POST /api/enquiry`. */
export const TURNSTILE_HEADER = 'x-turnstile-token'

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

// A challenge that has not answered by then is given up, and the route refuses the submit.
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
    // Needed to send a form at all, so it loads whatever the cookie choice.
    element.dataset.cookieyes = 'cookieyes-necessary'
    element.onload = () => resolve((window as Window & { turnstile?: Turnstile }).turnstile ?? null)
    element.onerror = () => {
      // A failed load is tried again at the next submit.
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
  if (!SITE_KEY) {
    return {}
  }

  const turnstile = await loadTurnstile()

  if (!turnstile) {
    return {}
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
        sitekey: SITE_KEY,
        callback: (value) => settle(value),
        'error-callback': () => settle(null),
        'timeout-callback': () => settle(null),
      })
    } catch {
      settle(null)
    }
  })

  // A token is single-use, so the widget goes once it has answered; the next submit runs a new challenge.
  try {
    if (widgetId) {
      turnstile.remove(widgetId)
    }
  } catch {
    // Already gone.
  }

  container.remove()

  return token ? { [TURNSTILE_HEADER]: token } : {}
}
