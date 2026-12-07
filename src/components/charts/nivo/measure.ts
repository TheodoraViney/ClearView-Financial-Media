export const FONT_SIZE = 12
export const LINE_HEIGHT = 15

const NARROW = new Set("ijlI.,:;'|!()[]{}ft  ")
const WIDE = new Set('mwMW@%')

/**
 * The drawn width of `text` in Onest at `size`, estimated per character class. The estimate errs wide, so a label sized
 * by it never runs past the space it was given; the server and the PDF cannot measure text.
 */
export function textWidth(text: string, size = FONT_SIZE): number {
  let em = 0

  for (const char of text) {
    if (NARROW.has(char)) em += 0.3
    else if (WIDE.has(char)) em += 0.88
    else if (/[A-Z]/.test(char)) em += 0.68
    else if (/[0-9]/.test(char)) em += 0.6
    else em += 0.56
  }

  return Math.ceil(em * size)
}

function truncate(text: string, maxWidth: number): string {
  if (textWidth(text) <= maxWidth) return text

  let cut = text

  while (cut.length > 1 && textWidth(`${cut.trimEnd()}…`) > maxWidth) cut = cut.slice(0, -1)

  return `${cut.trimEnd()}…`
}

/** `text` broken into at most `maxLines` lines of `maxWidth`, the last one cut with an ellipsis when it does not fit. */
export function wrapText(text: string, maxWidth: number, maxLines: number): { lines: string[]; cut: boolean } {
  const lines: string[] = []
  let line = ''

  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word

    if (!line || textWidth(next) <= maxWidth) line = next
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)

  const source =
    lines.length > maxLines ? [...lines.slice(0, maxLines - 1), lines.slice(maxLines - 1).join(' ')] : lines
  const fitted = source.map((each) => truncate(each, maxWidth))

  return { lines: fitted, cut: fitted.some((each, index) => each !== source[index]) }
}

function tickStep(span: number, count: number): number {
  const rough = span / Math.max(count, 1)
  const power = 10 ** Math.floor(Math.log10(rough))
  const error = rough / power

  if (error >= Math.sqrt(50)) return 10 * power
  if (error >= Math.sqrt(10)) return 5 * power
  if (error >= Math.sqrt(2)) return 2 * power

  return power
}

/** About `count` round ticks covering [min, max]; the first and last are the scale's ends. */
export function niceTicks(min: number, max: number, count: number): number[] {
  const low = Math.min(min, max)
  const high = low === max ? low + 1 : Math.max(min, max)
  const step = tickStep(high - low, count)
  const places = Math.max(0, -Math.floor(Math.log10(step)))
  const start = Math.floor(low / step + 1e-9)
  const end = Math.ceil(high / step - 1e-9)

  return Array.from({ length: end - start + 1 }, (_, index) => Number(((start + index) * step).toFixed(places)))
}
