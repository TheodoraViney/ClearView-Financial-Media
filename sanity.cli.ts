import { fileURLToPath } from 'node:url'

import { defineCliConfig } from 'sanity/cli'

import { STUDIO_HOST } from './src/sanity/studio-host'

const projectId = 'hcxqlh4h'
const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET ?? 'production'

/**
 * The Studio build (`sanity dev`, `sanity build`, `sanity deploy`) shares its source with the Next app, which reads
 * public settings as `process.env.NEXT_PUBLIC_*`. The Sanity CLI only passes `SANITY_STUDIO_*` through, so the names
 * the Studio code reads are written into the bundle here. All of them are public values.
 */
const PUBLIC_ENV: Record<string, string | undefined> = {
  NEXT_PUBLIC_SANITY_PROJECT_ID: projectId,
  NEXT_PUBLIC_SANITY_DATASET: dataset,
  NEXT_PUBLIC_SANITY_API_VERSION: process.env.NEXT_PUBLIC_SANITY_API_VERSION,
  // Which site the previews and the Studio's API calls point at, see src/brands.ts.
  NEXT_PUBLIC_SITE_ENV: process.env.NEXT_PUBLIC_SITE_ENV ?? 'development',
  NEXT_PUBLIC_DEV_HTTPS: process.env.NEXT_PUBLIC_DEV_HTTPS,
  NEXT_PUBLIC_GAM_NETWORK_CODE: process.env.NEXT_PUBLIC_GAM_NETWORK_CODE,
  NEXT_PUBLIC_STUDIO_STANDALONE: 'true',
  // Read by src/brands.ts on the server only; defined so the browser never meets a bare `process`.
  DEFAULT_BRAND: undefined,
}

export default defineCliConfig({
  api: { projectId, dataset },
  studioHost: STUDIO_HOST,
  // The Studio version is the one in package.json, the same the schema and types are built against.
  deployment: { autoUpdates: false },
  typegen: {
    path: './src/**/*.{ts,tsx,js,jsx}',
    schema: './schema.json',
    generates: './src/sanity/types.ts',
  },
  vite: (config) => ({
    ...config,
    resolve: {
      ...config.resolve,
      alias: { ...config.resolve?.alias, '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    define: {
      ...config.define,
      ...Object.fromEntries(
        Object.entries(PUBLIC_ENV).map(([name, value]) => [`process.env.${name}`, JSON.stringify(value) ?? 'undefined']),
      ),
    },
  }),
})
