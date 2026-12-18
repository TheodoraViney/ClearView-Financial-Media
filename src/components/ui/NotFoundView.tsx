import { NOT_FOUND_COPY } from '@/lib/not-found-copy'

import { BouncingDigits } from './BouncingDigits.client'
import { Button } from './Button'

export interface NotFoundTexts {
  title?: string
  description?: string
  buttonLabel?: string
}

// Spacing as the design: 64 / 96 above and below from md, 16 / 32 / 64 at the sides, heading 16 / 24 below the numeral.
export function NotFoundView({
  title = NOT_FOUND_COPY.title,
  description = NOT_FOUND_COPY.description,
  buttonLabel = NOT_FOUND_COPY.buttonLabel,
}: NotFoundTexts) {
  return (
    <main
      aria-labelledby="error-title"
      className="flex flex-auto flex-col items-center justify-center px-side py-16 md:py-24"
    >
      <div className="flex w-full max-w-140 flex-col items-center text-center">
        <BouncingDigits text="404" />
        <h1 id="error-title" className="mt-4 text-heading-section font-medium text-balance md:mt-6">
          {title}
        </h1>
        <p className="mt-4 max-w-110 text-base leading-copy text-pretty text-grey">{description}</p>
        <div className="mt-8 flex justify-center">
          <Button href="/" size="compact" padding="wide">
            {buttonLabel}
          </Button>
        </div>
      </div>
    </main>
  )
}
