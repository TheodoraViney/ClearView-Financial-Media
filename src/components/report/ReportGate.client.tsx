'use client'

import { stegaClean } from 'next-sanity'
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react'

import { Checkbox } from '@/components/ui/Checkbox'
import { cx } from '@/components/ui/cx'
import { FormField } from '@/components/ui/FormField'
import {
  HoneypotField,
  SendError,
  SubmitButton,
  useFieldValidation,
  validateFields,
  type FieldErrors,
} from '@/components/ui/FormFieldControl.client'
import { Heading } from '@/components/ui/Heading'
import { Input } from '@/components/ui/Input'
import { track } from '@/lib/analytics'
import { HONEYPOT_FIELD } from '@/lib/honeypot'
import {
  REPORT_ACCESS_ENDPOINT,
  REPORT_ACCESS_FIELD_ORDER,
  REPORT_ACCESS_FIELDS,
  reportUnlockKey,
  UNLOCKED_VALUE,
  type ReportAccessField,
  type ReportAccessRequest,
  type ReportAccessResponse,
} from '@/lib/report-access'
import type { ResearchReportBodyView } from '@/lib/research-report'
import { turnstileHeaders } from '@/lib/turnstile'

export type ReportGateView = ResearchReportBodyView['gate']

// Hover and focus rings as the subscribe pop-up: 180ms ease-out.
const MOTION = 'out'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// ---------------------------------------------------------------------------------------------------------------
// The unlock flag: localStorage per report, mirrored in memory so an unlock holds for this page even where storage
// throws (blocked site data), and broadcast so every gate and PDF button of the report updates in the same tab.

const unlockedInMemory = new Set<string>()
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('storage', listener)

  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

function isUnlocked(slug: string) {
  if (unlockedInMemory.has(slug)) {
    return true
  }

  try {
    return window.localStorage.getItem(reportUnlockKey(slug)) === UNLOCKED_VALUE
  } catch {
    return false
  }
}

function markUnlocked(slug: string) {
  unlockedInMemory.add(slug)

  try {
    window.localStorage.setItem(reportUnlockKey(slug), UNLOCKED_VALUE)
  } catch {
    // Storage is blocked or full: the unlock lasts for this page only.
  }

  listeners.forEach((listener) => listener())
}

/** Whether the report is unlocked in this browser. Locked on the server and in the first client render. */
function useReportUnlocked(slug: string) {
  const key = stegaClean(slug)

  return useSyncExternalStore(
    subscribe,
    () => isUnlocked(key),
    () => false,
  )
}

/**
 * Renders `children` only once the report is unlocked, or always when its gate is off: the PDF button. Nothing on the
 * server, so a gated report's static HTML never carries the button.
 */
export function ReportUnlockedOnly({
  slug,
  gateEnabled,
  children,
}: {
  slug: string
  gateEnabled: boolean
  children: ReactNode
}) {
  const unlocked = useReportUnlocked(slug)

  return gateEnabled && !unlocked ? null : children
}

// ---------------------------------------------------------------------------------------------------------------

const text = (data: FormData, name: string) => {
  const value = data.get(name)

  return typeof value === 'string' ? value.trim() : ''
}

/**
 * The locked part of a research report. While locked, `children` stay in the markup (the page is static and
 * indexable) but are clipped, faded, blurred and inert, and the email form sits over their lower edge. Unlocked, or with
 * the gate off, they render plainly; the same tree is kept, so nothing inside remounts. Validation is the enquiry
 * forms' (every error at once, focus on the first invalid control); the CMS has one message for any field, shown once
 * under the fields and linked from each invalid control. Success sets the flag, sends `report_unlock` and moves focus to
 * the start of the revealed text.
 */
export function ReportGate({
  slug,
  reportTitle,
  gate,
  children,
}: {
  slug: string
  reportTitle: string
  gate: ReportGateView
  children: ReactNode
}) {
  const unlocked = useReportUnlocked(slug)
  const locked = gate.enabled && !unlocked
  const id = useId()
  const headingId = `${id}-heading`
  const textId = `${id}-text`
  const fieldErrorId = `${id}-field-error`
  const contentRef = useRef<HTMLDivElement>(null)
  const formRef = useRef<HTMLDivElement>(null)
  const sending = useRef(false)
  const focusOnUnlock = useRef(false)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const { labels } = gate

  useEffect(() => {
    if (!locked && focusOnUnlock.current) {
      focusOnUnlock.current = false
      contentRef.current?.focus()
    }
  }, [locked])

  // A heading inside the locked part (a section nav or contents link, or the address's hash) would scroll the clipped
  // box and land on blurred text: the reader is taken to the form instead.
  useEffect(() => {
    const content = contentRef.current

    if (!locked || !content) {
      return
    }

    const lockedTarget = (hash: string | null | undefined) => {
      let id = ''

      try {
        id = hash?.startsWith('#') ? decodeURIComponent(hash.slice(1)) : ''
      } catch {
        return null
      }

      const target = id ? document.getElementById(id) : null

      return target && content.contains(target) ? target : null
    }

    const goToForm = (focus: boolean) => {
      content.parentElement?.scrollTo({ top: 0 })
      formRef.current?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' })

      if (focus) {
        formRef.current?.querySelector<HTMLInputElement>('input:not([tabindex="-1"])')?.focus({ preventScroll: true })
      }
    }

    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return
      }

      const link = (event.target as Element | null)?.closest?.('a[href^="#"]')

      if (link && lockedTarget(link.getAttribute('href'))) {
        event.preventDefault()
        event.stopPropagation()
        goToForm(true)
      }
    }

    if (lockedTarget(window.location.hash)) {
      goToForm(false)
    }

    document.addEventListener('click', onClick, true)

    return () => document.removeEventListener('click', onClick, true)
  }, [locked])

  const validate = (data: FormData): FieldErrors<ReportAccessField> => ({
    ...validateFields(REPORT_ACCESS_FIELDS, data, () => labels.fieldError),
    ...(data.get('consent') ? {} : { consent: labels.fieldError }),
  })

  const { errors, onSubmit, onChange, show } = useFieldValidation<ReportAccessField>(REPORT_ACCESS_FIELD_ORDER, validate)
  const hasFieldError = REPORT_ACCESS_FIELD_ORDER.some((name) => errors[name])
  const describe = (name: ReportAccessField) => (errors[name] ? fieldErrorId : undefined)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    const form = event.currentTarget
    const data = new FormData(form)

    if (!onSubmit(event) || sending.current) {
      return
    }

    const cleanSlug = stegaClean(slug)
    const request: ReportAccessRequest = {
      slug: cleanSlug,
      firstName: text(data, 'firstName'),
      lastName: text(data, 'lastName'),
      company: text(data, 'company'),
      email: text(data, 'email'),
      consent: true,
      [HONEYPOT_FIELD]: text(data, HONEYPOT_FIELD),
    }

    sending.current = true
    setPending(true)
    setFailed(false)

    let answer: ReportAccessResponse | null = null

    try {
      const response = await fetch(REPORT_ACCESS_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await turnstileHeaders()) },
        body: JSON.stringify(request),
      })

      answer = (await response.json().catch(() => null)) as ReportAccessResponse | null
    } catch {
      answer = null
    }

    sending.current = false
    setPending(false)

    if (answer?.status === 'success') {
      track('report_unlock', { report: stegaClean(reportTitle) })
      focusOnUnlock.current = true
      markUnlocked(cleanSlug)
      return
    }

    if (answer?.status === 'error' && answer.reason === 'invalid-email') {
      show(form, { email: labels.fieldError })
      return
    }

    if (answer?.status === 'error' && answer.reason === 'invalid' && answer.fields.length > 0) {
      show(form, Object.fromEntries(answer.fields.map((name) => [name, labels.fieldError])))
      return
    }

    setFailed(true)
  }

  return (
    <div>
      <div className={cx(locked && 'relative max-h-112 overflow-hidden')}>
        <div
          ref={contentRef}
          tabIndex={-1}
          inert={locked}
          className={cx('outline-none', locked && 'blur-[3px] select-none')}
        >
          {children}
        </div>
        {locked && (
          <div aria-hidden="true" className="absolute inset-0 bg-linear-to-b from-background/0 via-background/70 to-background" />
        )}
      </div>

      {locked && (
        <div ref={formRef} className="relative -mt-40 flex flex-col gap-6 rounded-sm bg-white p-6 shadow-modal inset-ring inset-ring-border md:mx-auto md:max-w-2xl md:p-8">
          <div className="flex flex-col gap-3">
            {gate.heading && (
              <Heading as={gate.heading.as} id={headingId} className="text-title-xl font-medium text-foreground">
                {gate.heading.text}
              </Heading>
            )}
            {gate.text && (
              <p id={textId} className="text-base leading-copy text-pretty text-grey">
                {gate.text}
              </p>
            )}
          </div>

          <form
            noValidate
            aria-labelledby={gate.heading ? headingId : undefined}
            aria-describedby={gate.text ? textId : undefined}
            aria-busy={pending}
            onSubmit={handleSubmit}
            onInput={onChange}
            onChange={onChange}
            className="flex flex-col gap-6"
          >
            <div className="grid gap-6 md:grid-cols-2 md:gap-x-4">
              {REPORT_ACCESS_FIELDS.map((field) => (
                <FormField key={field.name} label={labels[field.name]} required={field.required}>
                  {(control) => (
                    <Input
                      {...control}
                      aria-invalid={Boolean(errors[field.name])}
                      aria-describedby={describe(field.name)}
                      size="sm"
                      motion={MOTION}
                      hover
                      name={field.name}
                      type={field.type}
                      inputMode={field.type === 'email' ? 'email' : undefined}
                      autoComplete={field.autoComplete}
                      maxLength={field.maxLength}
                    />
                  )}
                </FormField>
              ))}
            </div>

            <Checkbox
              size="sm"
              target="tall"
              motion={MOTION}
              name="consent"
              aria-required
              aria-invalid={Boolean(errors.consent)}
              aria-describedby={describe('consent')}
              label={labels.consent}
            />

            {hasFieldError && (
              <p id={fieldErrorId} role="alert" className="text-caption text-error">
                {labels.fieldError}
              </p>
            )}

            <HoneypotField />

            {failed && <SendError>{labels.error}</SendError>}

            <div className="flex">
              <SubmitButton pending={pending} motion={MOTION}>
                {labels.submit}
              </SubmitButton>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
