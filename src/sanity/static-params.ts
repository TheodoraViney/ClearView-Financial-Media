export const PLACEHOLDER_SLUG = '__placeholder__'

// Cache Components rejects an empty generateStaticParams, so an unseeded dataset needs one throwaway path that the page 404s.
export function withPlaceholder(slugs: { slug: string }[]): { slug: string }[] {
  return slugs.length > 0 ? slugs : [{ slug: PLACEHOLDER_SLUG }]
}

// Whether this build prerenders CMS content. Vercel preview builds do not: their Sanity reads go to the API CDN and
// their 'use cache' entries die with the deployment. Production and local builds (no VERCEL_ENV) do.
// VERCEL_ENV, not NEXT_PUBLIC_SITE_ENV: SITE_ENV says which hosts a build serves and was `staging` on Production too.
export function prerendersContent(): boolean {
  const vercelEnv = process.env.VERCEL_ENV
  return vercelEnv === undefined || vercelEnv === 'production'
}
