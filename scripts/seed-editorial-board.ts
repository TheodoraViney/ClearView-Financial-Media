/**
 * One-off: the Editorial Board from the legacy clearviewpublishing.com/about/global-editorial-board page.
 *
 *   bun scripts/seed-editorial-board.ts <board.json>                      dry run: checks and prints both phases
 *   bun scripts/seed-editorial-board.ts <board.json> --apply              phase 1
 *   bun scripts/seed-editorial-board.ts <board.json> --apply --publish    phase 2
 *   --backup-dir=<dir>   where --apply writes its backup (default docs/internal/backups)
 *
 * `board.json` lists the board by region in page order, each member with `existingSanityPerson._id`: every one must be
 * a published `person`, listed once. People are never created or patched; differences between the legacy page and
 * the person records are reported only.
 *
 * Phase 1 creates the Editorial Board document (EDITORIAL_BOARD_ID), published, and a draft Editorial Board page on
 * every brand (`page-editorial-board-{brand}`, slug `editorial-board`), for review in Presentation.
 * Phase 2 publishes those pages, adds Editorial Board to each header (ClearView: "About us" becomes a dropdown with
 * About us and Editorial Board; publications: a link at the end) and to each footer after the About link, and points
 * the ClearView redirect from /about/global-editorial-board at the new page.
 *
 * Both phases back up every document they change first, patch with ifRevisionId, and stop when a document they would
 * change has an unpublished draft or release version. Re-running a phase skips what is already done.
 * Delete this script after the migration is merged.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { createClient } from '@sanity/client'

import { BRAND_KEYS, type BrandKey, EDITORIAL_BOARD_ID, footerDocumentId, headerDocumentId } from '@/brands'

const args = process.argv.slice(2)
const file = args.find((arg) => !arg.startsWith('--'))
const apply = args.includes('--apply')
const publish = args.includes('--publish')
const backupDir = args.find((arg) => arg.startsWith('--backup-dir='))?.slice('--backup-dir='.length) ?? 'docs/internal/backups'

if (!file || (publish && !apply)) {
  throw new Error('Usage: bun scripts/seed-editorial-board.ts <board.json> [--apply [--publish]] [--backup-dir=<dir>]')
}

const {
  NEXT_PUBLIC_SANITY_PROJECT_ID: projectId,
  NEXT_PUBLIC_SANITY_DATASET: dataset,
  SANITY_API_WRITE_TOKEN: writeToken,
  SANITY_API_READ_TOKEN: readToken,
} = process.env
const token = apply ? writeToken : (writeToken ?? readToken)

if (!projectId || !dataset || !token) {
  throw new Error(`Missing NEXT_PUBLIC_SANITY_PROJECT_ID, NEXT_PUBLIC_SANITY_DATASET or ${apply ? 'SANITY_API_WRITE_TOKEN' : 'a Sanity token'} in .env.local.`)
}

const client = createClient({ projectId, dataset, apiVersion: '2026-09-01', useCdn: false, token, perspective: 'raw' })

// ---------------------------------------------------------------------------------------------------------------------
// Fixed content

const PAGE_SLUG = 'editorial-board'
const PAGE_TITLE = 'Editorial Board'
const LINK_LABEL = 'Editorial Board'
const LINK_KEY = 'editorial-board'
const BLOCK = {
  _key: 'editorial-board',
  _type: 'editorialBoardBlock',
  breadcrumbHomeLabel: 'Home',
  breadcrumbLabel: 'Editorial Board',
  title: 'Global Editorial Board',
}
const ABOUT_PAGE_ID = 'page-about-clearview'
const REDIRECT_ID = 'redirect-clearview-about-global-editorial-board'
const REDIRECT_SOURCE = '/about/global-editorial-board'

const pageId = (brand: BrandKey) => `page-editorial-board-${brand}`
const internalLink = (ref: string) => ({ kind: 'internal', internal: { _type: 'reference', _ref: ref } })
const boardLink = (brand: BrandKey) => ({
  _key: LINK_KEY,
  _type: 'navLink',
  label: LINK_LABEL,
  link: internalLink(pageId(brand)),
})

// ---------------------------------------------------------------------------------------------------------------------
// Source

type Member = {
  name: string
  jobTitle: string | null
  company: string | null
  existingSanityPerson?: { _id?: string } | null
}
type Source = { regions: { title: string; members: Member[] }[] }

const source = JSON.parse(readFileSync(file, 'utf8')) as Source
const problems: string[] = []
const ids = source.regions.flatMap((region) => region.members.map((member) => member.existingSanityPerson?._id ?? ''))

for (const region of source.regions) {
  for (const member of region.members) {
    if (!member.existingSanityPerson?._id) {
      problems.push(`${region.title} / ${member.name}: no existingSanityPerson._id`)
    }
  }
}

for (const id of new Set(ids)) {
  if (id && ids.filter((other) => other === id).length > 1) {
    problems.push(`${id} is listed ${ids.filter((other) => other === id).length} times`)
  }
}

if (ids.some((id) => id.includes('.'))) {
  problems.push('A person id contains a dot (a draft or private id)')
}

// ---------------------------------------------------------------------------------------------------------------------
// Live data

type Person = {
  _id: string
  _type: string
  title: string | null
  jobTitle: string | null
  companies: (string | null)[] | null
  hasPhoto: boolean
  hasBio: boolean
}
type Doc = { _id: string; _type: string; _rev: string; [field: string]: unknown }
type NavLink = { _key: string; _type: string; label?: string; link?: { kind?: string; internal?: { _ref?: string } } }
type NavItem = NavLink & { links?: NavLink[] }
type Column = { _key: string; title?: string; links?: NavLink[] }

const touchedIds = [
  EDITORIAL_BOARD_ID,
  ...BRAND_KEYS.flatMap((brand) => [pageId(brand), headerDocumentId(brand), footerDocumentId(brand)]),
  REDIRECT_ID,
]

const live = await client.fetch<{
  people: Person[]
  docs: Doc[]
  versions: string[]
  slugTaken: { _id: string; brand: string }[]
}>(
  `{
    "people": *[_id in $ids]{
      _id, _type, title, jobTitle, "companies": companies[]->title,
      "hasPhoto": defined(photo.asset), "hasBio": count(bio) > 0
    },
    "docs": *[_id in $touched || _id in $draftPages],
    "versions": *[_id in $drafts || _id in path("versions.**")]._id,
    "slugTaken": *[_type == "page" && slug.current == $slug && !(_id in $touched || _id in $draftPages)]{ _id, brand }
  }`,
  {
    ids: ids.filter(Boolean),
    touched: touchedIds,
    draftPages: BRAND_KEYS.map((brand) => `drafts.${pageId(brand)}`),
    drafts: touchedIds.map((id) => `drafts.${id}`),
    slug: PAGE_SLUG,
  },
)

const people = new Map(live.people.map((person) => [person._id, person]))
const docs = new Map(live.docs.map((doc) => [doc._id, doc]))
// Unpublished drafts and release versions of the documents this script changes. The page drafts are its own.
const versionsOf = (id: string) =>
  live.versions.filter(
    (versionId) => versionId === `drafts.${id}` || (versionId.startsWith('versions.') && versionId.endsWith(`.${id}`)),
  )

for (const id of new Set(ids.filter(Boolean))) {
  const person = people.get(id)

  if (!person) {
    problems.push(`${id}: no published document`)
  } else if (person._type !== 'person') {
    problems.push(`${id}: a ${person._type}, not a person`)
  }
}

for (const taken of live.slugTaken) {
  problems.push(`Another page (${taken._id}, ${taken.brand}) already has the slug ${PAGE_SLUG}`)
}

// ---------------------------------------------------------------------------------------------------------------------
// Report: the legacy page against the person records (never patched)

const norm = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim()
const differences: string[] = []

for (const region of source.regions) {
  for (const member of region.members) {
    const person = people.get(member.existingSanityPerson?._id ?? '')

    if (!person) {
      continue
    }

    const company = person.companies?.[0] ?? null
    const lines = [
      norm(member.name) !== norm(person.title) && `name "${norm(member.name)}" vs person "${norm(person.title)}"`,
      norm(member.jobTitle) !== norm(person.jobTitle) &&
        `job title "${norm(member.jobTitle)}" vs person "${norm(person.jobTitle)}"`,
      norm(member.company) !== norm(company) &&
        `company "${norm(member.company)}" vs person's first company "${norm(company)}"`,
      !person.hasPhoto && 'person has no photo (initials show)',
      !person.hasBio && 'person has no biography (the name opens nothing)',
    ].filter(Boolean)

    if (lines.length > 0) {
      differences.push(`  ${region.title} / ${member.name} (${person._id}):\n${lines.map((line) => `    - ${line}`).join('\n')}`)
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Phase 1: the board document and the draft pages

const board = {
  _id: EDITORIAL_BOARD_ID,
  _type: 'editorialBoard',
  regions: source.regions.map((region) => ({
    _key: region.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    _type: 'personGroup',
    name: region.title,
    people: region.members.map((member) => ({
      _key: member.existingSanityPerson?._id ?? '',
      _type: 'reference',
      _ref: member.existingSanityPerson?._id ?? '',
    })),
  })),
}

const draftPage = (brand: BrandKey) => ({
  _id: `drafts.${pageId(brand)}`,
  _type: 'page',
  brand,
  title: PAGE_TITLE,
  slug: { _type: 'slug', current: PAGE_SLUG },
  seo: { _type: 'seo', title: PAGE_TITLE },
  blocks: [BLOCK],
})

type Step = { id: string; describe: string; backup?: Doc }
const phase1: Step[] = []
const phase1Docs: Record<string, unknown>[] = []

if (docs.has(EDITORIAL_BOARD_ID)) {
  phase1.push({ id: EDITORIAL_BOARD_ID, describe: 'exists already: left as it is' })
} else {
  phase1Docs.push(board)
  phase1.push({
    id: EDITORIAL_BOARD_ID,
    describe: `create, published: ${board.regions.map((region) => `${region.name} ${region.people.length}`).join(', ')}`,
  })
}

for (const brand of BRAND_KEYS) {
  const id = pageId(brand)

  if (docs.has(id)) {
    phase1.push({ id, describe: 'published already: no draft made' })
  } else if (docs.has(`drafts.${id}`)) {
    phase1.push({ id: `drafts.${id}`, describe: 'draft exists already: left as it is' })
  } else {
    phase1Docs.push(draftPage(brand))
    phase1.push({ id: `drafts.${id}`, describe: `create draft: /${PAGE_SLUG} on ${brand}, block "${BLOCK.title}"` })
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Phase 2: publish the pages, link them from the headers and footers, move the redirect

type Patch = { id: string; rev: string; ops: Record<string, unknown>; describe: string }
const phase2Publish: string[] = []
const phase2Patches: Patch[] = []
const phase2Notes: string[] = []

for (const brand of BRAND_KEYS) {
  const id = pageId(brand)

  if (docs.has(id) && !docs.has(`drafts.${id}`)) {
    phase2Notes.push(`${id}: published already`)
  } else {
    phase2Publish.push(id)
  }
}

const isAbout = (link: NavLink) => link.link?.kind === 'internal' && link.link.internal?._ref === ABOUT_PAGE_ID
const hasBoardLink = (links: NavLink[] | undefined) =>
  (links ?? []).some((link) => link._key === LINK_KEY || link.link?.internal?._ref?.startsWith('page-editorial-board-'))

for (const brand of BRAND_KEYS) {
  const header = docs.get(headerDocumentId(brand))
  const navigation = (header?.navigation ?? []) as NavItem[]

  if (!header) {
    problems.push(`${headerDocumentId(brand)}: missing`)
  } else if (navigation.some((item) => hasBoardLink([item, ...(item.links ?? [])]))) {
    phase2Notes.push(`${header._id}: links the Editorial Board already`)
  } else if (brand === 'clearview') {
    // "About us" becomes a dropdown with the same label, holding the About us link as it was and Editorial Board.
    const about = navigation.find((item) => item._type === 'navLink' && isAbout(item))

    if (!about) {
      problems.push(`${header._id}: no top-level link to ${ABOUT_PAGE_ID} to turn into a dropdown`)
    } else {
      const { _key: aboutKey, ...aboutLink } = about
      const group = {
        _key: aboutKey,
        _type: 'navGroup',
        label: about.label,
        links: [{ ...aboutLink, _key: 'about-us' }, boardLink(brand)],
      }
      phase2Patches.push({
        id: header._id,
        rev: header._rev,
        ops: { set: { [`navigation[_key=="${aboutKey}"]`]: group } },
        describe: `navigation: "${about.label}" link → dropdown "${about.label}" [${about.label} → ${ABOUT_PAGE_ID}, ${LINK_LABEL} → ${pageId(brand)}]`,
      })
    }
  } else {
    const last = navigation.at(-1)
    phase2Patches.push({
      id: header._id,
      rev: header._rev,
      ops: { insert: { after: 'navigation[-1]', items: [boardLink(brand)] } },
      describe: `navigation: append "${LINK_LABEL}" → ${pageId(brand)} after "${last?.label ?? ''}" (item ${navigation.length + 1}: ${[...navigation.map((item) => item.label), LINK_LABEL].join(' | ')})`,
    })
  }

  const footer = docs.get(footerDocumentId(brand))
  const columns = (footer?.columns ?? []) as Column[]

  if (!footer) {
    problems.push(`${footerDocumentId(brand)}: missing`)
  } else if (columns.some((column) => hasBoardLink(column.links))) {
    phase2Notes.push(`${footer._id}: links the Editorial Board already`)
  } else {
    // The column holding the About link, found by what it links to rather than by its position or key.
    const column = columns.find((candidate) => (candidate.links ?? []).some(isAbout))
    const about = column?.links?.find(isAbout)

    if (!column || !about) {
      problems.push(`${footer._id}: no column with a link to ${ABOUT_PAGE_ID}`)
    } else {
      const labels = (column.links ?? []).flatMap((link) => (link === about ? [link.label, LINK_LABEL] : [link.label]))
      phase2Patches.push({
        id: footer._id,
        rev: footer._rev,
        ops: {
          insert: { after: `columns[_key=="${column._key}"].links[_key=="${about._key}"]`, items: [boardLink(brand)] },
        },
        describe: `column "${column.title}": insert "${LINK_LABEL}" → ${pageId(brand)} after "${about.label}" (${labels.join(' | ')})`,
      })
    }
  }
}

const redirect = docs.get(REDIRECT_ID) as (Doc & { source?: string; destination?: NavLink['link'] }) | undefined

if (!redirect) {
  phase2Notes.push(`${REDIRECT_ID}: missing, nothing to move`)
} else if (redirect.source !== REDIRECT_SOURCE) {
  problems.push(`${REDIRECT_ID}: source is ${redirect.source}, expected ${REDIRECT_SOURCE}`)
} else if (redirect.destination?.internal?._ref === pageId('clearview')) {
  phase2Notes.push(`${REDIRECT_ID}: points at the Editorial Board already`)
} else {
  phase2Patches.push({
    id: redirect._id,
    rev: redirect._rev,
    ops: { set: { destination: internalLink(pageId('clearview')) } },
    describe: `destination ${redirect.destination?.internal?._ref ?? JSON.stringify(redirect.destination)} → ${pageId('clearview')}`,
  })
}

// Drafts and release versions of what this script would change; the page drafts are phase 1's own.
const blocked = [
  ...versionsOf(EDITORIAL_BOARD_ID),
  ...phase2Patches.flatMap((patch) => versionsOf(patch.id)),
  ...BRAND_KEYS.flatMap((brand) => versionsOf(pageId(brand)).filter((id) => id.startsWith('versions.'))),
]

// ---------------------------------------------------------------------------------------------------------------------
// Print

const total = source.regions.reduce((sum, region) => sum + region.members.length, 0)
console.log(`Source: ${file}`)
console.log(`Regions: ${source.regions.map((region) => `${region.title} ${region.members.length}`).join(', ')} (${total} people)`)
console.log(`People found published as person: ${[...new Set(ids)].filter((id) => people.get(id)?._type === 'person').length}`)

console.log(`\nChecks: ${problems.length === 0 ? 'passed' : `${problems.length} problem(s)`}`)
problems.forEach((problem) => console.log(`  ! ${problem}`))
console.log(`Unpublished drafts or versions of documents to change: ${blocked.length === 0 ? 'none' : blocked.join(', ')}`)

console.log(`\nPerson records against the legacy page (report only, people are not changed): ${differences.length} people`)
differences.forEach((line) => console.log(line))

console.log('\nPhase 1 (--apply):')
phase1.forEach((step) => console.log(`  ${step.id}: ${step.describe}`))
console.log('\n  Editorial Board document:')
board.regions.forEach((region) => {
  console.log(`    ${region.name} (${region.people.length}):`)
  region.people.forEach((ref, index) => {
    const person = people.get(ref._ref)
    console.log(`      ${index + 1}. ${person?.title ?? '?'} (${ref._ref})`)
  })
})

console.log('\nPhase 2 (--apply --publish):')
phase2Publish.forEach((id) => console.log(`  ${id}: publish the draft`))
phase2Patches.forEach((patch) => console.log(`  ${patch.id} (rev ${patch.rev}): ${patch.describe}`))
phase2Notes.forEach((note) => console.log(`  ${note}`))

if (problems.length > 0 || blocked.length > 0) {
  console.log('\nStopped: fix the problems above first.')
  process.exit(1)
}

if (!apply) {
  console.log('\nDry run. Pass --apply for phase 1, --apply --publish for phase 2.')
  process.exit(0)
}

// ---------------------------------------------------------------------------------------------------------------------
// Write

const backup = (name: string, content: unknown) => {
  mkdirSync(backupDir, { recursive: true })
  const path = join(backupDir, `editorial-board-${name}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
  writeFileSync(path, JSON.stringify(content, null, 2))
  console.log(`\nBackup: ${path}`)
}

if (!publish) {
  // Nothing existing is changed: createIfNotExists only. The backup records that the ids were free.
  backup('phase1', { existing: touchedIds.filter((id) => docs.has(id)), created: phase1Docs.map((doc) => doc._id) })
  const transaction = client.transaction()
  phase1Docs.forEach((doc) => transaction.createIfNotExists(doc as { _id: string; _type: string }))
  const result = await transaction.commit()
  console.log(`Phase 1 done: ${phase1Docs.length} documents (transaction ${result.transactionId}).`)
  process.exit(0)
}

const drafts = await client.fetch<Doc[]>(`*[_id in $ids]`, { ids: phase2Publish.map((id) => `drafts.${id}`) })
const missing = phase2Publish.filter((id) => !drafts.some((draft) => draft._id === `drafts.${id}`))

if (missing.length > 0) {
  throw new Error(`No draft to publish for ${missing.join(', ')}: run phase 1 first.`)
}

backup('phase2', {
  pages: Object.fromEntries(phase2Publish.map((id) => [id, docs.get(id) ?? null])),
  patched: Object.fromEntries(phase2Patches.map((patch) => [patch.id, docs.get(patch.id)])),
})

if (drafts.length > 0) {
  await client.action(
    drafts.map((draft) => ({
      actionType: 'sanity.action.document.publish' as const,
      draftId: draft._id,
      publishedId: draft._id.replace(/^drafts\./, ''),
      ifDraftRevisionId: draft._rev,
    })),
  )
  console.log(`Published ${drafts.length} pages.`)
}

const transaction = client.transaction()
phase2Patches.forEach((patch) => transaction.patch(patch.id, { ...patch.ops, ifRevisionID: patch.rev }))
const result = await transaction.commit()
console.log(`Phase 2 done: ${phase2Patches.length} documents patched (transaction ${result.transactionId}).`)
