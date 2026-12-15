'use client'

import { createContext, use, useState, type ReactNode } from 'react'

import { SUBSCRIBE_OPTIONS_ENDPOINT, type SubscribeOptions } from '@/lib/subscribe'

import { SubscribeModal } from './SubscribeModal.client'
import type { SubscribeModalData, SubscribeOpenOptions } from './types'

const NO_OPTIONS: SubscribeOptions = { countries: [], industries: [] }

const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [])

let optionsRequest: Promise<SubscribeOptions> | null = null

/**
 * Brevo's Country and Industry lists, read once per page from the CDN-cached route. Empty lists, which hide the two
 * fields, when it fails; the next opening asks again.
 */
function loadSubscribeOptions(): Promise<SubscribeOptions> {
  optionsRequest ??= fetch(SUBSCRIBE_OPTIONS_ENDPOINT)
    .then((response) => (response.ok ? response.json() : null))
    .then((body: Partial<Record<keyof SubscribeOptions, unknown>> | null) => {
      const options = { countries: strings(body?.countries), industries: strings(body?.industries) }

      if (options.countries.length === 0 && options.industries.length === 0) {
        optionsRequest = null
      }

      return options
    })
    .catch(() => {
      optionsRequest = null

      return NO_OPTIONS
    })

  return optionsRequest
}

type SubscribeModalApi = { open: (options?: SubscribeOpenOptions) => void }

const SubscribeModalContext = createContext<SubscribeModalApi | null>(null)

/** Opens the brand's subscribe pop-up. Null outside the provider (draft-mode loading shell): triggers render nothing. */
export function useSubscribeModal(): SubscribeModalApi | null {
  return use(SubscribeModalContext)
}

/** Renders its children only inside the provider, for a block that is nothing without the pop-up. */
export function IfSubscribeModal({ children }: { children: ReactNode }) {
  return useSubscribeModal() ? children : null
}

/**
 * The brand's subscribe pop-up, one per brand shell around header, page and footer, so every trigger (header,
 * mobile menu, Subscribe banner, ClearView "Stay informed") opens the same one. Each opening starts a fresh form.
 * The first opening loads Country and Industry; until they arrive the two fields are not shown.
 */
export function SubscribeModalProvider({ data, children }: { data: SubscribeModalData; children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; session: number; options: SubscribeOpenOptions }>({
    open: false,
    session: 0,
    options: {},
  })

  const [selectOptions, setSelectOptions] = useState<SubscribeOptions | null>(null)

  const api: SubscribeModalApi = {
    open: (options = {}) => {
      setState((current) => ({ open: true, session: current.session + 1, options }))

      if (!selectOptions?.countries.length && !selectOptions?.industries.length) {
        void loadSubscribeOptions().then(setSelectOptions)
      }
    },
  }

  return (
    <SubscribeModalContext value={api}>
      {children}
      <SubscribeModal
        key={state.session}
        data={data}
        options={selectOptions}
        open={state.open}
        prefill={state.options.prefill}
        location={state.options.location}
        returnFocus={state.options.returnFocus}
        onClose={() => setState((current) => ({ ...current, open: false }))}
      />
    </SubscribeModalContext>
  )
}
