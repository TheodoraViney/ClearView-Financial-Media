import 'server-only'

import type { NextRequest } from 'next/server'

import { studioOrigin } from '@/sanity/studio-host'

/**
 * CORS for the API routes Studio calls with the editor's Sanity token. Studio is hosted by Sanity on its own origin,
 * so the browser only lets it read these answers when they name that origin. Nothing else is allowed, and no
 * cookies are involved: the routes still check the bearer token on every call.
 */

const corsHeaders = (request: Request): Record<string, string> => {
  const origin = request.headers.get('origin')

  return origin && origin === studioOrigin()
    ? { 'access-control-allow-origin': origin, vary: 'Origin' }
    : { vary: 'Origin' }
}

/** Wraps a route handler so every answer, errors included, carries the CORS headers. */
export function withStudioCors<Context>(handler: (request: NextRequest, context: Context) => Promise<Response>) {
  return async (request: NextRequest, context: Context) => {
    const response = await handler(request, context)

    for (const [name, value] of Object.entries(corsHeaders(request))) {
      response.headers.set(name, value)
    }

    return response
  }
}

/** The OPTIONS handler: the browser asks first, because the real call carries an Authorization header. */
export function studioPreflight(request: NextRequest) {
  return new Response(null, {
    status: 204,
    headers: {
      ...corsHeaders(request),
      'access-control-allow-methods': 'GET, POST',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-max-age': '600',
    },
  })
}
