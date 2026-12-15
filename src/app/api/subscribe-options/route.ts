import { connection } from 'next/server'

import { subscribeOptions } from '@/lib/subscribe-options'

/**
 * GET /api/subscribe-options, Brevo's Country and Industry lists as `SubscribeOptions`, loaded by the subscribe pop-up
 * when it opens. The same answer on every host.
 *
 * The CDN keeps it for a day, so Brevo is read about once a day per host however many readers open the pop-up. Empty
 * lists (Brevo could not be read) are kept for 10 minutes only. Never read by a page render: see
 * src/lib/subscribe-options.ts.
 */
export async function GET() {
  // Read at request time, not prerendered at build: a new Brevo option shows without a deploy.
  await connection()

  const options = await subscribeOptions()
  const empty = options.countries.length === 0 && options.industries.length === 0

  return Response.json(options, {
    headers: {
      'Cache-Control': empty
        ? 'public, max-age=0, s-maxage=600'
        : 'public, max-age=0, s-maxage=86400, stale-while-revalidate=86400',
    },
  })
}
