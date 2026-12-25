import { describe, expect, mock, test } from 'bun:test'

mock.module('server-only', () => ({}))
process.env.NEXT_PUBLIC_SANITY_PROJECT_ID ??= 'test'
process.env.NEXT_PUBLIC_SANITY_DATASET ??= 'test'

const { newsletterUtmCampaign } = await import('./newsletter-date')
const { renderNewsletterEmail } = await import('./newsletter-email')

describe('newsletter UTM', () => {
  test('campaign is the UK issue date', () => {
    expect(newsletterUtmCampaign(new Date('2026-12-10T07:00:00Z'))).toBe('newsletter_2026-12-10')
    // 23:30 UTC on 30 June is already 1 July in London (BST).
    expect(newsletterUtmCampaign(new Date('2026-06-30T23:30:00Z'))).toBe('newsletter_2026-07-01')
  })

  test('site links carry the legacy parameters, banners and unsubscribe do not', () => {
    const html = renderNewsletterEmail({
      brand: 'wealthbriefing',
      brandTitle: null,
      domain: null,
      logo: null,
      copy: { readFullStory: 'Read the full story', readMore: 'Read more' },
      subject: 'Subject',
      date: 'Thursday 10 December 2026',
      utmCampaign: 'newsletter_2026-12-10',
      posts: [
        { title: 'First', excerpt: null, slug: 'first-post', image: null },
        { title: 'Second', excerpt: null, slug: 'second-post', image: null },
      ],
      topBanner: null,
      bottomBanner: null,
    })
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1].replaceAll('&amp;', '&'))
    const site = hrefs.filter((href) => href.startsWith('http'))

    expect(site.length).toBeGreaterThan(3)
    for (const href of site) {
      const url = new URL(href)

      expect(url.searchParams.get('utm_source')).toBe('newsletter')
      expect(url.searchParams.get('utm_medium')).toBe('email')
      expect(url.searchParams.get('utm_campaign')).toBe('newsletter_2026-12-10')
      expect(url.searchParams.get('utm_content')).toBe('wealthbriefing')
      expect(url.searchParams.has('email')).toBe(false)
    }
    expect(hrefs).toContain('{{ unsubscribe }}')
  })
})
