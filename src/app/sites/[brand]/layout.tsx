import type { Metadata } from 'next'
import { draftMode } from 'next/headers'
import { notFound } from 'next/navigation'
import { VisualEditing } from 'next-sanity/visual-editing'
import { Suspense, type CSSProperties, type ReactNode } from 'react'

import { BRAND_KEYS, BRANDS, brandColorVars, brandOrigin, isBrandKey, type BrandKey } from '@/brands'
import { Footer } from '@/components/blocks/Footer'
import { Header } from '@/components/blocks/Header'
import { toSubscribeModal } from '@/components/blocks/subscribe-modal'
import { SubscribeModalProvider } from '@/components/sections/subscribe/SubscribeModalProvider.client'
import { AfterLoad } from '@/components/ui/AfterLoad.client'
import { AnalyticsEvents } from '@/components/ui/AnalyticsEvents.client'
import { CookieConsent } from '@/components/ui/CookieConsent'
import { ExitPreview } from '@/components/ui/ExitPreview.client'
import { InPageDialogs } from '@/components/ui/Dialog.client'
import { GptLoader } from '@/components/ui/Gpt.client'
import { PrefetchOff } from '@/components/ui/PrefetchOff.client'
import { SkipLink, SkipTarget } from '@/components/ui/SkipLink'
import { WebVitals } from '@/components/ui/WebVitals.client'
import type { SubscribeModalData } from '@/components/sections/subscribe/types'
import { GAM_NETWORK_CODE } from '@/lib/gam'
import { fetchShell } from '@/sanity/brand-title'
import { toShareImage } from '@/sanity/image'
import { getDynamicFetchOptions, SanityLive, type DynamicFetchOptions } from '@/sanity/live'
import { expireSanityTags } from '@/sanity/live-actions'
import { brandIcons, fetchBrandSeo } from '@/sanity/seo'

export function generateStaticParams() {
  return BRAND_KEYS.map((brand) => ({ brand }))
}

// Brand settings name every page of the brand: the brand title is the default title, and "Name in titles" the suffix
// of a page that sets its own. They also give the defaults a page without its own metadata shows (description, share
// image), the favicon and the X handle. Published content only, so it shares the layout's published shell cache entry
// and needs no draft mode. No canonical or og:url here: a page inheriting them would point at another address.
export async function generateMetadata({ params }: { params: Promise<{ brand: string }> }): Promise<Metadata> {
  const { brand } = await params

  if (!isBrandKey(brand)) {
    return {}
  }

  const defaults = await fetchBrandSeo(brand)
  const image = toShareImage(defaults.image)
  const description = defaults.description ?? undefined

  return {
    metadataBase: new URL(brandOrigin(brand)),
    title: { default: defaults.siteName, template: `%s | ${defaults.titleName}` },
    description,
    icons: brandIcons(defaults.favicon),
    openGraph: {
      type: 'website',
      siteName: defaults.siteName,
      locale: 'en_GB',
      description,
      images: image ? [{ ...image, alt: image.alt || defaults.siteName }] : undefined,
    },
    twitter: { card: 'summary_large_image', ...(defaults.xHandle ? { site: defaults.xHandle } : {}) },
  }
}

export default async function BrandLayout({
  params,
  children,
}: {
  params: Promise<{ brand: string }>
  children: ReactNode
}) {
  const { brand } = await params

  if (!isBrandKey(brand)) {
    notFound()
  }

  const { isEnabled: isDraftMode } = await draftMode()

  // Live and Visual Editing are mounted here, for the brand pages only.
  // InPageDialogs keeps dialogs out of the top layer so Sanity's overlays can sit above them; draft mode only.
  // PrefetchOff: each Live event refreshes the router, and every visible link would prefetch again uncached.
  if (isDraftMode) {
    return (
      <>
        {/* data-preview: what only editors see, such as the ad slots' placeholder labels. No box of its own. */}
        <div data-preview className="contents">
          <PrefetchOff>
            <InPageDialogs>
              <Suspense fallback={<BrandShell brand={brand}>{children}</BrandShell>}>
                <DynamicBrandShell brand={brand}>{children}</DynamicBrandShell>
              </Suspense>
            </InPageDialogs>
          </PrefetchOff>
        </div>
        <SanityLive includeDrafts />
        <VisualEditing />
        <ExitPreview />
      </>
    )
  }

  return (
    <>
      {/* Before the shell, so consent defaults and the banner come ahead of everything that could set a cookie. */}
      <CookieConsent brand={brand} />
      <CachedBrandShell brand={brand} perspective="published" stega={false}>
        {children}
      </CachedBrandShell>
      {/* No Sanity Live for readers on Production: the Sanity Function (functions/invalidate-tags, targeting the
          production deployment through /api/revalidate-tags) expires the same sync tags with no tab open. A Live
          connection in every reader's and crawler's browser cost two uncached Sanity API requests (CORS preflight and
          the event stream) per page view. Preview deployments and local dev keep it, as the Function never reaches
          their caches.
          Cache expiry only: the tab is never refreshed, not after a publish, a Live API restart or a goaway (the
          default polls router.refresh() every 30 s). `false`, as functions cannot cross to the client; goaway then logs
          its reason through console.error. It waits for the page to load instead of sharing the first paint's bandwidth.
          Not on archive articles: Cloudflare keeps those pages until a purge (src/proxy.ts, ARCHIVE_EDGE_CACHE), so one
          can carry the Server Action id of a build long gone, and the call would fail. */}
      {process.env.VERCEL_ENV !== 'production' && (
        <AfterLoad skipPathPrefix="/archive/">
          <SanityLive includeDrafts={false} action={expireSanityTags} onRestart={false} onGoAway={false} />
        </AfterLoad>
      )}
      {/* Ads on the live site only: in draft mode and Presentation the slots stay placeholders. */}
      {GAM_NETWORK_CODE && <GptLoader publication={brand} />}
      {/* Conversion events to the dataLayer, live site only: editors' clicks and previews are not conversions. */}
      <AnalyticsEvents />
      {/* Field Core Web Vitals, live site only: previews run Visual Editing and measure the editor, not readers. */}
      <WebVitals />
    </>
  )
}

async function DynamicBrandShell({
  brand,
  children,
}: {
  brand: BrandKey
  children: ReactNode
}) {
  const { perspective, variant, stega } = await getDynamicFetchOptions()

  return (
    <CachedBrandShell
      brand={brand}
      perspective={perspective}
      variant={variant}
      stega={stega}
    >
      {children}
    </CachedBrandShell>
  )
}

async function CachedBrandShell({
  brand,
  children,
  perspective,
  variant,
  stega,
}: { brand: BrandKey; children: ReactNode } & DynamicFetchOptions) {
  const { data } = await fetchShell(brand, { perspective, variant, stega })

  return (
    <BrandShell
      brand={brand}
      header={<Header data={data} brand={brand} />}
      footer={<Footer data={data} brand={brand} />}
      subscribe={toSubscribeModal(data, brand) ?? undefined}
    >
      {children}
    </BrandShell>
  )
}

// The draft-mode Suspense fallback renders the shell without header and footer until the shell data arrives, and
// without the subscribe pop-up, so its triggers render nothing until then; so does a brand without its pop-up document.
// The footer follows the page's <main>, which each page renders inside children.
// Brand colours are inlined from src/brands.ts, the one source shared with the newsletter email.
function BrandShell({
  brand,
  header,
  footer,
  subscribe,
  children,
}: {
  brand: BrandKey
  header?: ReactNode
  footer?: ReactNode
  subscribe?: SubscribeModalData
  children: ReactNode
}) {
  const content = (
    <>
      <SkipLink />
      {header}
      <SkipTarget />
      {children}
      {footer}
    </>
  )

  return (
    <div
      data-brand={brand}
      className="flex min-h-full flex-col"
      style={brandColorVars(BRANDS[brand].colors) as CSSProperties}
    >
      {subscribe ? <SubscribeModalProvider data={subscribe}>{content}</SubscribeModalProvider> : content}
    </div>
  )
}
