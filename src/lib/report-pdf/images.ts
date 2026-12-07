/** An image on the Sanity CDN: its URL (with the editor's crop, if any) and its pixel size. */
export type RemoteImage = { src: string; width: number; height: number }

/** Image bytes React-PDF can embed, with their pixel size. */
export type LoadedImage = { data: Buffer; format: 'png' | 'jpg'; width: number; height: number }

const SANITY_CDN = 'https://cdn.sanity.io/images/'
const TIMEOUT_MS = 10_000

const isPng = (data: Buffer) => data.length > 24 && data.readUInt32BE(0) === 0x89504e47
const isJpeg = (data: Buffer) => data.length > 4 && data[0] === 0xff && data[1] === 0xd8

function pngSize(data: Buffer) {
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) }
}

/** The size in a JPEG's first start-of-frame segment. */
function jpegSize(data: Buffer) {
  let offset = 2

  while (offset + 9 < data.length) {
    if (data[offset] !== 0xff) return null

    const marker = data[offset + 1]
    const length = data.readUInt16BE(offset + 2)

    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { width: data.readUInt16BE(offset + 7), height: data.readUInt16BE(offset + 5) }
    }

    offset += 2 + length
  }

  return null
}

/**
 * `image` from the Sanity CDN as PNG (logos, which may be SVG or transparent) or JPEG (photographs), at most `width`
 * pixels wide. Null for anything that is not a Sanity CDN image, a failed request or bytes that are not the asked
 * format, so a missing image never fails the document.
 */
export async function loadImage(
  image: RemoteImage | null | undefined,
  { width, format }: { width: number; format: 'png' | 'jpg' },
): Promise<LoadedImage | null> {
  if (!image?.src.startsWith(SANITY_CDN)) return null

  const params = new URLSearchParams({ w: String(width), fm: format, fit: 'max' })

  if (format === 'jpg') {
    params.set('q', '85')
    params.set('bg', 'ffffff')
  }

  try {
    const response = await fetch(`${image.src}${image.src.includes('?') ? '&' : '?'}${params}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })

    if (!response.ok) return null

    const data = Buffer.from(await response.arrayBuffer())
    const size = format === 'png' ? (isPng(data) ? pngSize(data) : null) : isJpeg(data) ? jpegSize(data) : null

    return size && size.width > 0 && size.height > 0 ? { data, format, ...size } : null
  } catch {
    return null
  }
}
