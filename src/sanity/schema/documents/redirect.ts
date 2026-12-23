import { ArrowRightIcon } from '@sanity/icons/ArrowRight'
import { defineArrayMember, defineField, defineType, type ValidationContext } from 'sanity'

import { BRAND_KEYS, BRANDS, isBrandKey, type BrandKey } from '@/brands'
import {
  normalizeRedirectPath,
  redirectDestinationProblem,
  redirectSourceProblem,
  redirectTarget,
  targetSite,
} from '@/lib/cms-redirects'
import { COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID } from '@/lib/company-engagement'
import { resolveHref, type ResolvableLink } from '@/lib/links'

import { LINK_TARGET } from '../../fragments'
import { linkField } from '../fields'

const API_VERSION = '2026-09-01'

type RedirectValue = {
  _id?: string
  source?: string
  brands?: string[]
  destination?: { kind?: string; internal?: { _ref?: string }; external?: string; hub?: string }
}

type OtherRedirect = { _id: string; source?: string | null; brands?: string[] | null; destination?: ResolvableLink | null }

const brandsOf = (value: { brands?: (string | null)[] | null } | undefined): BrandKey[] =>
  (value?.brands ?? []).filter((brand): brand is BrandKey => Boolean(brand && isBrandKey(brand)))

const brandList = (brands: BrandKey[]) => brands.map((brand) => BRANDS[brand].title).join(', ')

/** The document's own draft and published ids, which the checks against other redirects leave out. */
function ownIds(context: ValidationContext) {
  const id = String(context.document?._id ?? '').replace(/^drafts\./, '')

  return { draft: `drafts.${id}`, published: id }
}

const clientOf = (context: ValidationContext) => context.getClient({ apiVersion: API_VERSION })

/** Every other redirect, drafts included, with its destination dereferenced as the site reads it. */
function otherRedirects(context: ValidationContext): Promise<OtherRedirect[]> {
  return clientOf(context).fetch(
    `*[_type == "redirect" && !(_id in [$draft, $published]) && !(_id in path("versions.**"))]{
      _id, source, brands, destination{ ${LINK_TARGET} }
    }`,
    ownIds(context),
    { perspective: 'raw' },
  )
}

/** The redirect's destination as the site resolves it: the referenced document's published version, else null. */
async function ownDestination(
  context: ValidationContext,
  destination: RedirectValue['destination'],
): Promise<{ link: ResolvableLink; unpublished: boolean } | null> {
  if (!destination?.kind) {
    return null
  }

  if (destination.kind !== 'internal') {
    return { link: { kind: destination.kind, external: destination.external, hub: destination.hub }, unpublished: false }
  }

  const ref = destination.internal?._ref

  if (!ref) {
    return null
  }

  const internal = await clientOf(context).fetch<ResolvableLink['internal']>(
    `*[_id == $ref][0]{ _type, "slug": slug.current, brand, brands }`,
    { ref },
    { perspective: 'raw' },
  )

  return { link: { kind: 'internal', internal }, unpublished: !internal }
}

/** Source rules, then no other redirect with the same source on a shared brand. */
async function sourceErrors(source: string | undefined, context: ValidationContext): Promise<string | true> {
  if (!source) {
    return true
  }

  const problem = redirectSourceProblem(source)

  if (problem) {
    return problem
  }

  const brands = brandsOf(context.document as RedirectValue)
  const taken = await clientOf(context).fetch<string[] | null>(
    `array::unique(*[
      _type == "redirect" && source == $source && !(_id in [$draft, $published]) && !(_id in path("versions.**"))
    ].brands[@ in $brands])`,
    { ...ownIds(context), source, brands },
    { perspective: 'raw' },
  )
  const overlap = brandsOf({ brands: taken })

  return overlap.length ? `Another redirect already has this source on ${brandList(overlap)}` : true
}

// Published documents with a fixed address that a source can take over, matched case-insensitively as sources are.
const ROUTABLE_AT = /* groq */ `{
  "page": *[_type == "page" && brand in $brands && lower(slug.current) == $pageSlug && !(_id in path("drafts.**"))][0].title,
  "post": *[_type == "post" && count(brands[@ in $brands]) > 0 && lower(slug.current) == $postSlug && !(_id in path("drafts.**"))][0].title,
  "record": *[
    "clearview" in $brands && !(_id in path("drafts.**")) && (
      (_type in ["awardsProgramme", "conferenceEvent"] && lower(slug.current) == $eventSlug)
      || (_type == "resource" && lower(slug.current) == $resourceSlug)
      || (
        _type == "company"
        && lower(slug.current) == $companySlug
        && lower(*[_type == "page" && _id == $companyEngagementId][0].slug.current) == $companyBase
      )
    )
  ][0].title
}`

const segmentAfter = (path: string, prefix: string) => {
  const match = new RegExp(`^${prefix}/([^/]+)$`).exec(path)

  return match ? match[1] : ''
}

/** Warnings: other redirects lead here (they will be chained), or a published page lives at this address. */
async function sourceWarnings(source: string | undefined, context: ValidationContext): Promise<string | true> {
  if (!source || redirectSourceProblem(source)) {
    return true
  }

  const brands = brandsOf(context.document as RedirectValue)
  const others = await otherRedirects(context)
  const leading = others.filter((other) =>
    brandsOf(other).some((brand) => {
      const target = redirectTarget(other.destination, brand)
      const site = target && targetSite(target)

      return site && brands.includes(site.brand) && normalizeRedirectPath(site.path) === source
    }),
  )

  if (leading.length) {
    const sources = leading.map((other) => other.source).filter(Boolean)

    return `Other redirects lead to this address (${sources.join(', ')}). Point them straight at this destination.`
  }

  const found = await clientOf(context).fetch<{ page?: string; post?: string; record?: string }>(ROUTABLE_AT, {
    brands,
    pageSlug: segmentAfter(source, ''),
    postSlug: segmentAfter(source, '/posts'),
    eventSlug: segmentAfter(source, '/events'),
    resourceSlug: segmentAfter(source, '/resource'),
    // A company profile sits under the Company Engagement page's current slug: /{engagement}/{company}.
    companyBase: /^\/([^/]+)\/[^/]+$/.exec(source)?.[1] ?? '',
    companySlug: /^\/[^/]+\/([^/]+)$/.exec(source)?.[1] ?? '',
    companyEngagementId: COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID,
  })
  const title = found.page ?? found.post ?? found.record

  return title ? `“${title}” is published at this address. The redirect will replace it.` : true
}

// Addresses that redirect on their own: archived articles have a canonical slug rule, legacy article URLs and old
// WordPress uploads a map (the uploads to the Sanity CDN, on ClearView Publishing; elsewhere they are a 404).
const SELF_REDIRECTING = /^\/(archive\/|(html\/)?article\.php(\/|$)|wp-content\/uploads\/)/

/** Destination rules for every brand of the redirect. */
async function destinationErrors(value: RedirectValue['destination'], context: ValidationContext): Promise<string | true> {
  const document = context.document as RedirectValue

  if (value?.kind === 'external' && value.external?.trim()) {
    const problem = redirectDestinationProblem(value.external.trim())

    if (problem) {
      return problem
    }
  }

  const own = await ownDestination(context, value)

  if (!own || own.unpublished) {
    return true
  }

  const source = document.source && !redirectSourceProblem(document.source) ? document.source : null
  const brands = brandsOf(document)
  let others: OtherRedirect[] | null = null

  for (const brand of brands) {
    if (!resolveHref(own.link, brand)) {
      return `This destination has no address on ${BRANDS[brand].title}`
    }

    const target = redirectTarget(own.link, brand)
    const site = target && targetSite(target)

    if (!site) {
      continue
    }

    const path = normalizeRedirectPath(site.path)

    if (SELF_REDIRECTING.test(path)) {
      return 'Archive, legacy article and old WordPress upload addresses redirect on their own. Choose the final address.'
    }

    // ClearView Publishing's addresses end in `/` (BRANDS.clearview.trailingSlash); the other brands' do not.
    if (site.path.length > 1 && site.path.endsWith('/') && !BRANDS[site.brand].trailingSlash) {
      return 'Remove the trailing / from the address'
    }

    if (site.brand === brand && path === source) {
      return 'The redirect points at itself'
    }

    others ??= await otherRedirects(context)

    const next = others.find((other) => other.source === path && brandsOf(other).includes(site.brand))

    if (next) {
      const final = resolveHref(next.destination, site.brand)

      return final
        ? `${site.path} is itself redirected. Point straight at ${final}.`
        : `${site.path} is itself redirected. Point straight at its destination.`
    }
  }

  return true
}

async function destinationWarnings(value: RedirectValue['destination'], context: ValidationContext): Promise<string | true> {
  const own = await ownDestination(context, value)

  return own?.unpublished ? 'The document is not published: the redirect stays off until it is.' : true
}

const destination = linkField({ name: 'destination', title: 'Destination', required: true, withLabel: false })

export const redirect = defineType({
  name: 'redirect',
  title: 'Redirect',
  type: 'document',
  icon: ArrowRightIcon,
  fields: [
    defineField({
      name: 'source',
      title: 'From path',
      type: 'string',
      description: 'For example /old-page: lowercase, without a trailing /.',
      validation: (Rule) => [
        Rule.required().custom(sourceErrors),
        Rule.custom(sourceWarnings).warning(),
      ],
    }),
    defineField({
      name: 'brands',
      title: 'Brands',
      type: 'array',
      of: [defineArrayMember({ type: 'string' })],
      options: {
        list: BRAND_KEYS.map((key) => ({ title: BRANDS[key].title, value: key })),
        layout: 'grid',
      },
      validation: (Rule) => Rule.required().min(1).unique(),
    }),
    defineField({
      ...destination,
      validation: (Rule) => [
        Rule.required().custom(destinationErrors),
        Rule.custom(destinationWarnings).warning(),
      ],
    }),
    defineField({
      name: 'permanent',
      title: 'Permanent (301)',
      type: 'boolean',
      initialValue: true,
    }),
    defineField({
      name: 'note',
      title: 'Note',
      type: 'text',
      rows: 2,
    }),
  ],
  orderings: [
    { title: 'Source A–Z', name: 'sourceAsc', by: [{ field: 'source', direction: 'asc' }] },
    { title: 'Recently updated', name: 'updatedDesc', by: [{ field: '_updatedAt', direction: 'desc' }] },
  ],
  preview: {
    select: {
      source: 'source',
      brands: 'brands',
      permanent: 'permanent',
      kind: 'destination.kind',
      external: 'destination.external',
      hub: 'destination.hub',
      internalType: 'destination.internal._type',
      internalSlug: 'destination.internal.slug.current',
      internalBrand: 'destination.internal.brand',
      internalBrands: 'destination.internal.brands',
    },
    prepare({ source, brands, permanent, kind, external, hub, internalType, internalSlug, internalBrand, internalBrands }) {
      const keys = brandsOf({ brands })
      const link: ResolvableLink = {
        kind,
        external,
        hub,
        internal: internalType
          ? { _type: internalType, slug: internalSlug, brand: internalBrand, brands: internalBrands }
          : null,
      }
      const target = (keys[0] && resolveHref(link, keys[0])) || '?'

      return {
        title: `${source || '?'} → ${target}`,
        subtitle: [keys.length ? brandList(keys) : 'No brand', permanent === false ? '302' : '301'].join(' · '),
      }
    },
  },
})
