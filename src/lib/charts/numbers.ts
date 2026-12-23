/*
 * The number check of the chart block's "Build from text" answer (generation.ts): every number in the answer must
 * occur in the text the model read.
 */

/*
 * What counts as one number, and when the source text vouches for it:
 * - A token starts at a digit, or at "." before a digit (".5" is 0.5), never right after a letter or a digit, so
 *   "COVID19", "Web3", "H1", "Q3" and "G20" hold no number. A "-" (or "−") right before it is its sign when the "-"
 *   itself follows no letter or digit: "-5%" is minus five, "30-44%" is a range, "COVID-19" is 19.
 * - Thousands separators: commas, and plain, no-break, figure, thin and narrow no-break spaces between groups of three
 *   ("1,200", "1 200"). The grouping must be valid ("1,2345" is 1 and 2345). A grouped number is the same number as
 *   its plain digits ("1,200" = "1200"), except a grouped number that reads as a year (four digits, 1900 to 2099):
 *   "2,023" is a count, not the year 2023, so it matches only another grouped "2,023". European "1.200" stays 1.2:
 *   a dot cannot be told from a decimal point.
 *   In the report text, a number grouped by plain spaces also counts as its separate parts ("30 100" may be 30 and
 *   100), so the report never fails to vouch for a figure because of a space; in the model's answer it is one number.
 * - A percentage is "%", "per cent", "per-cent", "percent" or "pc" after the number. A range "30-44%" makes both ends
 *   percentages.
 * - A score is "x / y" or "x out of y". It is vouched for when the report has x and states y as a scale ("out of y"
 *   or "/ y" somewhere), so "5.3 out of 7 … up from the 4.7 seen in 2023" vouches for "4.7 / 7", while "10 firms"
 *   never makes 10 a scale for "5.3 / 10". The parts of a pair in the report vouch for themselves as numbers.
 * - The sign is part of the number: "fell 5%" does not vouch for "-5%". A negative number in the report vouches for
 *   its absolute value too, because prose carries the sign in words ("fell 5%" from "-5%").
 * Numbers written as words ("seven per cent") are not read: the contract asks the model for digits.
 */

/** Dashes, minus and the spaces a PDF pastes in, made plain, so "30–44" and "5.3 / 7" read the same everywhere. */
function plainText(text: string): string {
  return (
    text
      // A no-break, figure, thin or narrow no-break space between digit groups is a thousands separator. NFKC would
      // turn it into a plain space, so it becomes a comma first.
      .replace(/(\d)[    ](?=\d{3}(?!\d))/g, '$1,')
      .normalize('NFKC')
      .replace(/[‐-―−]/g, '-')
      .replace(/[    ]/g, ' ')
  )
}

const NUMBER = new RegExp(
  [
    String.raw`(?<![\p{L}\p{N}])`,
    String.raw`(?:(?<sign>-)(?=\.?\d))?`,
    String.raw`(?:(?<int>\d{1,3}(?:,\d{3})+(?!\d|,\d)|\d{1,3}(?: \d{3})+(?!\d|,\d)|\d+)(?<dec>\.\d+)?|(?<bare>\.\d+))`,
    String.raw`(?<pct>\s*(?:%|[Pp]er[ -]?[Cc]ent\b|[Pp]ercent\b|pc\b))?`,
  ].join(''),
  'gu',
)

type NumberToken = {
  raw: string
  value: string
  percent: boolean
  /** Plain-space groups of the integer part, when it has more than one ("30 100" → ["30", "100"]). */
  spaceGroups: string[] | null
  start: number
  end: number
}

const YEAR_LIKE = (digits: string) => digits.length === 4 && Number(digits) >= 1900 && Number(digits) <= 2099

function toToken(match: RegExpMatchArray): NumberToken {
  const { sign, int, dec, bare, pct } = match.groups ?? {}
  const grouped = Boolean(int && /[, ]/.test(int))
  const digits = int ? int.replace(/[, ]/g, '') : '0'
  const number = String(Number(`${digits}${dec ?? bare ?? ''}`))
  const value = grouped && !dec && YEAR_LIKE(digits) ? `${digits[0]},${digits.slice(1)}` : number
  const start = match.index ?? 0

  return {
    raw: match[0].trim(),
    value: sign && Number(number) !== 0 ? `-${value}` : value,
    percent: Boolean(pct),
    spaceGroups: int && int.includes(' ') ? int.split(' ') : null,
    start,
    end: start + match[0].length,
  }
}

type Figure = { kind: 'number'; token: NumberToken } | { kind: 'score'; part: NumberToken; scale: NumberToken; raw: string }

const RANGE_BETWEEN = /^ ?- ?$/
const SCORE_BETWEEN = /^\s*(?:\/|out\s+of)\s*$/i

/** The numbers and scores in a text, in order. */
function figuresIn(text: string): Figure[] {
  const plain = plainText(text)
  const tokens = [...plain.matchAll(NUMBER)].map(toToken)
  const figures: Figure[] = []

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    const next = tokens[i + 1]
    const between = next ? plain.slice(token.end, next.start) : ''

    if (next && !token.percent && next.percent && RANGE_BETWEEN.test(between)) {
      token.percent = true
    }

    if (next && !token.percent && !next.percent && SCORE_BETWEEN.test(between)) {
      figures.push({ kind: 'score', part: token, scale: next, raw: plain.slice(token.start, next.end).trim() })
      i++
      continue
    }

    figures.push({ kind: 'number', token })
  }

  return figures
}

/** Every number of the report text, the ones it states as a percentage, and the ones it uses as a scale ("out of 7"). */
export type NumberIndex = { all: Set<string>; percent: Set<string>; scales: Set<string> }

export function indexNumbers(text: string): NumberIndex {
  const index: NumberIndex = { all: new Set(), percent: new Set(), scales: new Set() }

  const add = (value: string, percent: boolean) => {
    for (const each of value.startsWith('-') ? [value, value.slice(1)] : [value]) {
      index.all.add(each)

      if (percent) {
        index.percent.add(each)
      }
    }
  }

  const addToken = (token: NumberToken) => {
    add(token.value, token.percent)

    // "30 100" in the report may be two numbers: each part counts too, the last one with the percentage.
    token.spaceGroups?.forEach((group, i, groups) => add(String(Number(group)), token.percent && i === groups.length - 1))
  }

  for (const figure of figuresIn(text)) {
    if (figure.kind === 'score') {
      index.scales.add(figure.scale.value)
      addToken(figure.part)
      addToken(figure.scale)
    } else {
      addToken(figure.token)
    }
  }

  return index
}

/**
 * The numbers in `text` the report text does not contain. A percentage must be a percentage in the report too, so
 * "65 years" never vouches for "65%"; a score must be the same pair; any other number matches the same number in any
 * form (see the rules above).
 */
export function missingNumbers(text: string | null | undefined, index: NumberIndex): string[] {
  return figuresIn(text ?? '').flatMap((figure) => {
    if (figure.kind === 'score') {
      return index.all.has(figure.part.value) && index.scales.has(figure.scale.value) ? [] : [figure.raw]
    }

    const { token } = figure

    return (token.percent ? index.percent : index.all).has(token.value) ? [] : [token.raw]
  })
}

