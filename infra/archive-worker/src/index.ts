/**
 * Read-only front for the `wb-archive` R2 bucket.
 *
 * Three prefixes are reachable: `/records/{id}` serves one archived article as
 * JSON, `/media/{path}` serves an image or PDF it references, and
 * `/files/{sha1}.{ext}` serves a Sanity file asset from an R2 copy (see
 * `serveSanityFile`). Every other key in the bucket, such as
 * `meta/manifest.json`, is never served.
 */

// Objects never change once written. A new export writes new keys.
const HIT_CACHE_CONTROL = 'public, max-age=31536000, immutable'

// Short, so an object uploaded after a miss shows up within a minute.
const MISS_CACHE_CONTROL = 'public, max-age=60'

const ALLOW = 'GET, HEAD'

// Legacy ids are positive integers. The cap keeps the key space bounded.
const RECORD_ID = /^[1-9]\d{0,8}$/

// Checked after percent-decoding, so `%00` and `%0A` are caught too.
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F]/

/**
 * The only types served inline. Anything else, HTML above all, goes out as an
 * `application/octet-stream` download so it can never render on the origin.
 */
const INLINE_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
}

const INLINE_TYPE_VALUES = new Set(Object.values(INLINE_TYPES))

/**
 * Sanity files add the video and audio types the site plays in `<video>`: Safari refuses to play a video sent as
 * `application/octet-stream`. Still no HTML, SVG or other type that could run script on the brand origin.
 */
const FILE_INLINE_TYPE_VALUES = new Set([
  ...INLINE_TYPE_VALUES,
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
  'audio/mpeg',
  'audio/mp4',
])

/**
 * A Sanity file asset name: the sha1 of its content and its extension. Content-addressed, so a copy never goes stale.
 * Anything else under `/files/` is 404, so the Worker can never be used to fetch other Sanity paths.
 */
const SANITY_FILE = /^([0-9a-f]{40})\.([a-z0-9]{1,10})$/

/** R2 key prefix of the copies. Not reachable through `/media/` or `/records/`. */
const SANITY_FILES_PREFIX = 'sanity-files/'

/** The header the site's server sends with a record request. */
const RECORDS_TOKEN_HEADER = 'X-Archive-Token'

/**
 * `RECORDS_TOKEN` is an optional Worker secret. While it is unset, records are public, as media always is. Several
 * tokens separated by commas are all accepted, so one can be rotated without an outage.
 */
type RecordsEnv = Env & { RECORDS_TOKEN?: string }

export default {
  async fetch(request, env): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed\n', {
        status: 405,
        headers: { Allow: ALLOW, 'Content-Type': 'text/plain; charset=utf-8' },
      })
    }

    // `pathname` is still percent-encoded. The URL parser has already
    // resolved literal and `%2e` dot segments, so `/media/../x` arrives as `/x`.
    const { pathname } = new URL(request.url)

    if (pathname.startsWith('/records/')) {
      if (!(await recordsAllowed(request, (env as RecordsEnv).RECORDS_TOKEN))) {
        return new Response('Forbidden\n', {
          status: 403,
          headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
        })
      }

      const id = pathname.slice('/records/'.length)

      const response = RECORD_ID.test(id)
        ? await serve(request, env.ARCHIVE, `records/${id}.json`, () => 'application/json; charset=utf-8', false)
        : notFound()

      // The articles are indexed on the brand hosts. Media is not marked: its responses reach the brand hosts as they are.
      response.headers.set('X-Robots-Tag', 'noindex')

      return response
    }

    if (pathname.startsWith('/media/')) {
      const path = decodeMediaPath(pathname.slice('/media/'.length))

      if (path === null) {
        return new Response('Bad Request\n', {
          status: 400,
          headers: { 'Cache-Control': MISS_CACHE_CONTROL, 'Content-Type': 'text/plain; charset=utf-8' },
        })
      }

      return serve(request, env.ARCHIVE, `media/${path}`, mediaType, true)
    }

    if (pathname.startsWith('/files/')) {
      return serveSanityFile(request, env, pathname.slice('/files/'.length))
    }

    return notFound()
  },
} satisfies ExportedHandler<Env>

/**
 * A Sanity file asset (`cdn.sanity.io/files/{project}/{dataset}/{name}`) served from an R2 copy, on the brand hosts'
 * `/files/*` route. The site links its PDFs, videos and downloads here instead of to the Sanity CDN, whose bandwidth
 * is billed: Sanity is read once per file, when the first request copies it into R2, and never again.
 *
 * `?dl=` works as on the Sanity CDN: `?dl=` alone downloads the file, `?dl={name}` downloads it under that name.
 * When the copy cannot be made, the request is redirected to the Sanity CDN, so a file never goes missing because of
 * this Worker.
 */
async function serveSanityFile(request: Request, env: Env, name: string): Promise<Response> {
  if (!SANITY_FILE.test(name) || !env.SANITY_PROJECT_ID || !env.SANITY_DATASET) {
    return notFound()
  }

  const key = `${SANITY_FILES_PREFIX}${name}`
  const origin = `https://cdn.sanity.io/files/${env.SANITY_PROJECT_ID}/${env.SANITY_DATASET}/${name}`

  if ((await env.ARCHIVE.head(key)) === null) {
    let copied: boolean

    try {
      copied = await copySanityFile(env.ARCHIVE, key, origin)
    } catch (error) {
      console.error(`files: copy of ${name} failed`, error)

      return redirectToSanity(origin, new URL(request.url).search)
    }

    if (!copied) {
      return notFound()
    }
  }

  const response = await serve(request, env.ARCHIVE, key, mediaType, true, FILE_INLINE_TYPE_VALUES)
  const download = new URL(request.url).searchParams.get('dl')

  if (download !== null && response.status < 300) {
    response.headers.set('Content-Disposition', contentDisposition(download))
  }

  return response
}

/**
 * Streams the file from the Sanity CDN into R2. False when Sanity has no such file. Throws on any other failure. A
 * response without `Content-Length` is refused rather than buffered: R2 needs the length of a streamed upload, and a
 * 200 MB video does not fit in Worker memory.
 */
async function copySanityFile(bucket: R2Bucket, key: string, origin: string): Promise<boolean> {
  const upstream = await fetch(origin)

  if (upstream.status === 404) {
    await upstream.body?.cancel()

    return false
  }

  const length = Number(upstream.headers.get('Content-Length'))

  if (!upstream.ok || !upstream.body || !Number.isSafeInteger(length) || length <= 0) {
    await upstream.body?.cancel()

    throw new Error(`Sanity CDN answered ${upstream.status}, Content-Length ${upstream.headers.get('Content-Length')}`)
  }

  const contentType = upstream.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
  const stream = new FixedLengthStream(length)

  await Promise.all([
    upstream.body.pipeTo(stream.writable),
    bucket.put(key, stream.readable, { httpMetadata: contentType ? { contentType } : undefined }),
  ])

  return true
}

/** The Sanity CDN address as a temporary redirect: never cached, so the next request tries the copy again. */
function redirectToSanity(origin: string, search: string): Response {
  return new Response(null, { status: 302, headers: { Location: `${origin}${search}`, 'Cache-Control': 'no-store' } })
}

/** `attachment`, with the requested file name when there is one, encoded for any character (RFC 6266, RFC 8187). */
function contentDisposition(filename: string): string {
  const clean = filename.replace(/[\u0000-\u001F\u007F"\\/]/g, '').trim()

  return clean ? `attachment; filename*=UTF-8''${encodeURIComponent(clean)}` : 'attachment'
}

/** True when no token is configured, or the request carries one of the configured tokens. */
async function recordsAllowed(request: Request, configured: string | undefined): Promise<boolean> {
  const tokens = (configured ?? '')
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean)

  if (tokens.length === 0) {
    return true
  }

  const sent = request.headers.get(RECORDS_TOKEN_HEADER)

  if (!sent) {
    return false
  }

  // Compared as digests: equal length, in constant time.
  const digest = (value: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  const sentDigest = await digest(sent)
  let allowed = false

  for (const token of tokens) {
    if (crypto.subtle.timingSafeEqual(sentDigest, await digest(token))) {
      allowed = true
    }
  }

  return allowed
}

/**
 * Turns the encoded request path into the decoded, NFC-normalised key suffix
 * the uploader wrote. Returns null for anything that is not a plain relative
 * path: empty or dot segments, an encoded `/` or `\`, control characters, or
 * malformed percent-encoding.
 */
function decodeMediaPath(encoded: string): string | null {
  const segments: string[] = []

  for (const raw of encoded.split('/')) {
    let segment: string

    try {
      segment = decodeURIComponent(raw).normalize('NFC')
    } catch {
      return null
    }

    if (
      segment === '' ||
      segment === '.' ||
      segment === '..' ||
      segment.includes('/') ||
      segment.includes('\\') ||
      CONTROL_CHARACTERS.test(segment)
    ) {
      return null
    }

    segments.push(segment)
  }

  return segments.join('/')
}

/** Content type for a media object: the upload metadata, else the extension. */
function mediaType(object: R2Object): string {
  const stored = object.httpMetadata?.contentType?.split(';')[0].trim().toLowerCase()

  if (stored) {
    return stored
  }

  const extension = object.key.match(/\.([^./]+)$/)?.[1].toLowerCase() ?? ''

  return INLINE_TYPES[extension] ?? 'application/octet-stream'
}

async function serve(
  request: Request,
  bucket: R2Bucket,
  key: string,
  contentType: (object: R2Object) => string,
  allowRange: boolean,
  inline: ReadonlySet<string> = INLINE_TYPE_VALUES,
): Promise<Response> {
  let object: R2Object | R2ObjectBody | null

  if (request.method === 'HEAD') {
    object = await bucket.head(key)
  } else {
    try {
      // R2 parses If-None-Match, If-Match and Range straight from the headers.
      // A failed precondition returns the metadata without a body.
      object = await bucket.get(key, {
        onlyIf: request.headers,
        range: allowRange ? request.headers : undefined,
      })
    } catch {
      // R2 throws on a Range it cannot satisfy.
      return new Response(null, { status: 416, headers: { 'Cache-Control': MISS_CACHE_CONTROL } })
    }
  }

  if (object === null) {
    return notFound()
  }

  const headers = objectHeaders(object, contentType(object), allowRange, inline)

  if (request.method === 'HEAD') {
    if (noneMatch(request.headers.get('If-None-Match'), object.httpEtag)) {
      return new Response(null, { status: 304, headers })
    }

    headers.set('Content-Length', String(object.size))

    return new Response(null, { headers })
  }

  if (!('body' in object)) {
    const status = request.headers.has('If-Match') || request.headers.has('If-Unmodified-Since') ? 412 : 304

    return new Response(null, { status, headers })
  }

  const range = request.headers.has('Range') ? contentRange(object) : null

  if (range) {
    headers.set('Content-Range', range)

    return new Response(object.body, { status: 206, headers })
  }

  return new Response(object.body, { headers })
}

function objectHeaders(
  object: R2Object,
  contentType: string,
  allowRange: boolean,
  inline: ReadonlySet<string>,
): Headers {
  const headers = new Headers({
    'Cache-Control': HIT_CACHE_CONTROL,
    ETag: object.httpEtag,
    'Last-Modified': object.uploaded.toUTCString(),
    'X-Content-Type-Options': 'nosniff',
  })

  if (!inline.has(contentType) && !contentType.startsWith('application/json')) {
    headers.set('Content-Type', 'application/octet-stream')
    headers.set('Content-Disposition', 'attachment')
  } else {
    headers.set('Content-Type', contentType)
  }

  // An <img> ignores Content-Disposition, but a direct visit downloads the SVG
  // instead of running any script inside it on this origin.
  if (contentType === 'image/svg+xml') {
    headers.set('Content-Disposition', 'attachment')
  }

  if (allowRange) {
    headers.set('Accept-Ranges', 'bytes')
  }

  return headers
}

/** The `Content-Range` value for the slice R2 returned, or null for the whole object. */
function contentRange(object: R2ObjectBody): string | null {
  const range = object.range

  if (!range) {
    return null
  }

  let offset: number
  let length: number

  if ('suffix' in range && range.suffix !== undefined) {
    length = Math.min(range.suffix, object.size)
    offset = object.size - length
  } else {
    offset = 'offset' in range ? (range.offset ?? 0) : 0
    length = 'length' in range ? (range.length ?? object.size - offset) : object.size - offset
  }

  if (offset === 0 && length === object.size) {
    return null
  }

  return `bytes ${offset}-${offset + length - 1}/${object.size}`
}

/** Weak comparison of an If-None-Match list against the object's ETag. */
function noneMatch(header: string | null, etag: string): boolean {
  if (!header) {
    return false
  }

  const strip = (value: string) => value.trim().replace(/^W\//, '')

  return header.split(',').some((value) => value.trim() === '*' || strip(value) === strip(etag))
}

function notFound(): Response {
  return new Response('Not Found\n', {
    status: 404,
    headers: { 'Cache-Control': MISS_CACHE_CONTROL, 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
