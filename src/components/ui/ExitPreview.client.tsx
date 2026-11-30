'use client'

import dynamic from 'next/dynamic'

/*
 * Draft mode only. The button's hook comes from @sanity/visual-editing, whose overlay UI (@sanity/ui, styled-components,
 * framer-motion) is about 220 KB gzipped. Imported statically, the brand layout put those chunks on every live page too,
 * because a layout's client components share one chunk group. Loaded on demand, they reach editors only.
 */
export const ExitPreview = dynamic(() => import('./ExitPreviewButton.client'), { ssr: false })
