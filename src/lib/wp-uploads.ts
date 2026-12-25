/**
 * Old WordPress upload URLs on ClearView Publishing (`/wp-content/uploads/...`) and the map that redirects them to
 * the same file on the Sanity CDN.
 *
 * The map lives in `data/wp-uploads-redirects.json`, an object of `{ [upload key]: CDN URL }`, written by
 * `scripts/build-wp-uploads-redirects.mjs` with the functions below, so lookups and the build agree on the key. Keep
 * this file free of `@/` imports: the script loads it directly with Node.
 */

export const WP_UPLOADS_MAP = 'data/wp-uploads-redirects.json'

export const WP_UPLOADS_PREFIX = '/wp-content/uploads/'

/** Request header in which the proxy hands the original upload path to the redirect handler. */
export const WP_UPLOAD_URL_HEADER = 'x-wp-upload-url'

export function isWpUploadsPath(pathname: string): boolean {
  return pathname.startsWith(WP_UPLOADS_PREFIX)
}

/** A PDF in the old server's static Compliance Matters folder, outside WordPress. */
const COMPLIANCE_MATTERS_ISSUE = /^\/compliancematters\/issues\/(ComplianceMatters[^/]*\.pdf)\/*$/i

/**
 * The upload path for a legacy Compliance Matters issue (`/compliancematters/issues/{name}.pdf`): the same PDFs were
 * uploaded to WordPress in May 2015, so the upload redirect serves them. Null for any other path.
 */
export function complianceMattersUploadPath(pathname: string): string | null {
  const issue = COMPLIANCE_MATTERS_ISSUE.exec(pathname)

  return issue ? `${WP_UPLOADS_PREFIX}2015/05/${issue[1]}` : null
}

/**
 * Map key for an upload path: percent-decoded, NFC, without trailing slashes. Case is kept, as WordPress served it:
 * the handler tries the key as spelled first, then in lower case.
 */
export function wpUploadsKey(pathname: string): string {
  let path: string

  try {
    path = decodeURIComponent(pathname).normalize('NFC')
  } catch {
    path = pathname
  }

  return path.replace(/\/+$/, '')
}

/** File types a browser opens itself, as WordPress served them: no `?dl=`, so they open inline. */
const OPENS_INLINE = new Set(['pdf', 'mp4', 'm4v', 'webm', 'mov', 'mp3'])

/**
 * A Sanity asset id as its CDN URL. A file the browser cannot open (a .docx) downloads under its original name
 * (`?dl=`); a PDF or video opens inline, as it did on WordPress.
 */
export function sanityAssetUrl(assetId: string, projectId: string, dataset: string, filename?: string): string | null {
  const image = /^image-([0-9a-f]+)-(\d+x\d+)-([a-z0-9]+)$/.exec(assetId)

  if (image) {
    return `https://cdn.sanity.io/images/${projectId}/${dataset}/${image[1]}-${image[2]}.${image[3]}`
  }

  const file = /^file-([0-9a-f]+)-([a-z0-9]+)$/.exec(assetId)

  if (file) {
    const base = `https://cdn.sanity.io/files/${projectId}/${dataset}/${file[1]}.${file[2]}`

    return filename && !OPENS_INLINE.has(file[2]) ? `${base}?dl=${encodeURIComponent(filename)}` : base
  }

  return null
}

/** WordPress's resized copy of an image: `name-300x200.jpg` of `name.jpg`. */
const RESIZED = /^(.+)-(\d{1,5})x(\d{1,5})(\.[A-Za-z0-9]+)$/

/** WordPress 5.3+ keeps a large original as `name.jpg` and serves `name-scaled.jpg`. */
const SCALED = /^(.+)-scaled(\.[A-Za-z0-9]+)$/

/**
 * Map keys to try for an upload key that the map misses, each with the Sanity image parameters that stand in for
 * WordPress's own resizing: the original of a resized copy (`?w=&h=&fit=crop`, WordPress names the copy by its exact
 * size), and the `-scaled` and unscaled spellings of the same original. Parameters apply to images only.
 */
export function wpUploadsVariants(key: string): { key: string; params: string }[] {
  const variants: { key: string; params: string }[] = []
  const resized = RESIZED.exec(key)

  if (resized) {
    const [, stem, width, height, ext] = resized
    const params = `w=${Number(width)}&h=${Number(height)}&fit=crop`
    variants.push({ key: `${stem}${ext}`, params }, { key: `${stem}-scaled${ext}`, params })
  }

  const scaled = SCALED.exec(key)

  if (scaled) {
    variants.push({ key: `${scaled[1]}${scaled[2]}`, params: '' })
  } else {
    const ext = /\.[A-Za-z0-9]+$/.exec(key)

    if (ext) {
      variants.push({ key: `${key.slice(0, -ext[0].length)}-scaled${ext[0]}`, params: '' })
    }
  }

  return variants
}

const SANITY_IMAGE_URL = 'https://cdn.sanity.io/images/'

/**
 * The CDN URL for an upload key: the map's value for the key, else for its first variant (wpUploadsVariants) that the
 * map holds. A resized copy resolves only to an image, as the CDN resizes images alone. `get` looks one key up.
 */
export function resolveWpUpload(key: string, get: (key: string) => string | undefined): string | undefined {
  const exact = get(key)

  if (exact !== undefined) {
    return exact
  }

  for (const variant of wpUploadsVariants(key)) {
    const url = get(variant.key)

    if (url === undefined || (variant.params && !url.startsWith(SANITY_IMAGE_URL))) {
      continue
    }

    return variant.params ? `${url}${url.includes('?') ? '&' : '?'}${variant.params}` : url
  }

  return undefined
}
