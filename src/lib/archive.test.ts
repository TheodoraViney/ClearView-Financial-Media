import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test'

import { archiveRequest, parseLegacyHtmlArchiveId } from './archive'
import { archiveIndexEntry } from './archive-index'

describe('parseLegacyHtmlArchiveId', () => {
  test('reads the trailing id of a legacy static archive file', () => {
    expect(parseLegacyHtmlArchiveId('singapore_investment_director_returns_to_6041.html')).toBe(6041)
    expect(parseLegacyHtmlArchiveId('a_60.html')).toBe(60)
    expect(parseLegacyHtmlArchiveId('title%27s_with_encoding_929.html')).toBe(929)
  })

  test('refuses anything else', () => {
    for (const segment of [
      null,
      undefined,
      '',
      '6041',
      '6041.html',
      '_6041.html',
      'hsbcs_head_of_onshore_middle_east_private.html',
      'tax.html',
      'title_6041.htm',
      'title_6041.html.bak',
      'title_6041.HTML',
      'title_06041.html',
      'title_1234567890.html',
      'title-6041.html',
    ]) {
      expect(parseLegacyHtmlArchiveId(segment)).toBeNull()
    }
  })
})

describe('archiveRequest with a legacy static archive file', () => {
  const realFetch = globalThis.fetch
  const id = 6041
  const slug = 'singapore-investment-director-returns-to-commonwealth-private-bank-after-stint'

  beforeEach(() => {
    process.env.ARCHIVE_ORIGIN = 'https://archive.example'
    globalThis.fetch = mock(async (input: string | URL | Request) => {
      const url = String(input)

      return url === `https://archive.example/records/${id}`
        ? Response.json({ id, slug, publications: ['wealthbriefing'] })
        : new Response('not found', { status: 404 })
    }) as unknown as typeof fetch
  })

  afterEach(() => {
    globalThis.fetch = realFetch
  })

  test('the fixture id is in the archive index', () => {
    expect(archiveIndexEntry(id)).toBeDefined()
  })

  test('redirects once to the canonical article address', async () => {
    expect(await archiveRequest(`/archive/singapore_investment_director_returns_to_${id}.html`, true)).toEqual({
      action: 'redirect',
      path: `/archive/${id}/${slug}`,
    })
  })

  test('an id the archive does not hold is missing', async () => {
    await expect(archiveRequest('/archive/no_such_article_999999999.html', true)).resolves.toEqual({ action: 'missing' })
  })

  test('a host without the archive is missing', async () => {
    await expect(archiveRequest(`/archive/some_title_${id}.html`, false)).resolves.toEqual({ action: 'missing' })
  })

  test('only a single segment directly under /archive/ is read', async () => {
    await expect(archiveRequest(`/archive/${id}/some_title_${id}.html`, true)).resolves.toEqual({
      action: 'redirect',
      path: `/archive/${id}/${slug}`,
    })
    await expect(archiveRequest(`/archive/some_title_${id}.html/extra`, true)).resolves.toEqual({ action: 'missing' })
    await expect(archiveRequest('/archive/hsbcs_head_of_onshore_middle_east_private.html', true)).resolves.toEqual({
      action: 'missing',
    })
  })
})
