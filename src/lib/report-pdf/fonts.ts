import path from 'node:path'

import { Font } from '@react-pdf/renderer'

import { FONT_FAMILY } from './theme'

// Literal paths from the project root, so output file tracing can follow each file to the route's function.
const FACES = [
  { fontWeight: 400, src: path.join(process.cwd(), 'src/lib/report-pdf/fonts/Onest-Regular.ttf') },
  { fontWeight: 500, src: path.join(process.cwd(), 'src/lib/report-pdf/fonts/Onest-Medium.ttf') },
  { fontWeight: 600, src: path.join(process.cwd(), 'src/lib/report-pdf/fonts/Onest-SemiBold.ttf') },
  { fontWeight: 700, src: path.join(process.cwd(), 'src/lib/report-pdf/fonts/Onest-Bold.ttf') },
]

let registered = false

// React-PDF keeps one font registry per process, so the files are registered once. Onest has no italic: the upright
// faces stand in for it, so an italic span never fails the document. Hyphenation is off, as on the site.
export function registerReportFonts(): void {
  if (registered) return

  Font.register({
    family: FONT_FAMILY,
    fonts: FACES.flatMap((face) => [face, { ...face, fontStyle: 'italic' as const }]),
  })
  Font.registerHyphenationCallback((word) => [word])
  registered = true
}
