import { NextResponse } from 'next/server'

import { isBrandKey, isPreviewHost, resolveBrandFromHost } from '@/brands'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params
  const host = request.headers.get('host') ?? ''

  // The cookie is read only on preview hosts, so it is never set anywhere else.
  if (!isBrandKey(key) || resolveBrandFromHost(host) || !isPreviewHost(host)) {
    return new NextResponse(null, { status: 404 })
  }

  const url = new URL('/', request.url)
  const response = NextResponse.redirect(url)
  response.cookies.set('brand', key, {
    httpOnly: true,
    // Plain http only in local development.
    secure: url.protocol === 'https:',
    sameSite: 'lax',
    path: '/',
  })

  return response
}
