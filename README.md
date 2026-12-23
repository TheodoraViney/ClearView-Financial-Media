# WealthBriefing Group Platform

Consolidation of four WealthBriefing Group websites onto one Next.js and Sanity platform.
Client is ClearView Financial Media Ltd, London.
Delivery by FocusReactive.

This file is the project context.
It is the source of truth for agents and for new engineers.
Read it before you write schema or touch the archive pipeline.

## 1. The product

Four publications move to one codebase and one deployment.

| Brand | Domain | Role |
| --- | --- | --- |
| WealthBriefing | wealthbriefing.com | Editorial. 82% of traffic. Fronts the archive. |
| WealthBriefingAsia | wealthbriefingasia.com | Editorial. |
| Family Wealth Report | familywealthreport.com | Editorial. |
| ClearView Publishing | clearviewpublishing.com | Group front door. Events and awards. |

Each publication keeps its own apex domain.
This protects the SEO authority of each brand.
Do not propose consolidation to a single domain.

Awards programmes and conferences come first for the group.
This is why 242 event records get a scripted migration and 100,141 articles get frozen as static files.

## 2. Stack

- Next.js on Vercel Pro. One deployment serves all four domains.
- Sanity CMS, Growth plan.
- Cloudflare in front of Vercel. R2 for the static archive.
- Algolia Grow for search.
- Brevo for newsletter and signup forms.
- Google Ad Manager for advertising. CookieYes for consent.

Vercel functions default to `iad1`.
Pin them to `lhr1` or `fra1`.

## 2a. Codebase

Single Next.js 16 app at the repo root.
Sanity Studio is built from the same repo (`sanity.config.ts`) and hosted by Sanity at `https://wealthbriefing.sanity.studio`; `/studio` on the site redirects there.
One Vercel project serves all four domains.
Infrastructure and routing are described in `docs/infrastructure.md`.

### Commands

```
pnpm dev          # http://{brand}.localhost:3000, see docs/infrastructure.md section 8
pnpm certs        # one-time mkcert certificate for localhost and *.localhost
pnpm dev:https    # https://{brand}.localhost:3000, needed for cross-brand Presentation previews
pnpm studio:dev   # Studio at http://localhost:3333, next to pnpm dev
pnpm studio:deploy:staging     # build and publish Studio pointing at the staging hosts
pnpm studio:deploy:production  # same address, pointing at the live hosts
pnpm typegen      # extract schema and generate src/sanity/types.ts, run after any schema or query change
pnpm typecheck
pnpm lint
pnpm build
pnpm seed:brands  # create the four brand documents, needs SANITY_API_WRITE_TOKEN
pnpm seo:check --origin <production|staging|url>  # per-host SEO checklist, options in scripts/seo-check.mjs
```

Copy `.env.example` to `.env.local` and fill the two tokens.
`SANITY_API_BROWSER_TOKEN` is optional: a separate Viewer token that draft-mode browsers receive instead of the read token.

### Brand resolution

`src/proxy.ts` reads the `Host` header, maps it to a brand key in `src/brands.ts`, and rewrites the request to `/sites/{brand}/...`.
Pages live under `src/app/sites/[brand]/`.
Direct requests to `/sites/*` return 404, so the internal prefix is never reachable.
Unknown hosts (Vercel previews) fall back to `DEFAULT_BRAND`, switchable with the httpOnly `brand` cookie via `/api/brand/{key}`.
The cookie is ignored on known hosts, and `/api/brand/{key}` returns 404 there.
Outside development the fallback applies only to `*.vercel.app` and `localhost`; any other unknown host resolves no brand.

The prefix is `/sites`, not `/_sites`.
Next treats `_`-prefixed app folders as private and the URL-encoded workaround breaks `generateStaticParams`.

### Environments

`NEXT_PUBLIC_SITE_ENV` takes `development`, `staging` or `production`.
`development` points Studio previews at `http://{brand}.localhost:3000`, or `https://` when `NEXT_PUBLIC_DEV_HTTPS=true`.
`staging` points Studio previews at each brand's `vercel.app` staging host from `BRANDS[key].stagingHost` in `src/brands.ts`.
`production` points Studio previews at each brand's live primary host: `www` for the three publications, the apex for ClearView Publishing.

### Content model conventions

- Brand assignment is stored as brand KEY strings, not references. `post.brands` is a checkbox multiselect of editorial brands. `page.brand` is a radio of all four.
- Brand settings documents have fixed ids `brand-{key}` from `brandDocumentId()` in `src/brands.ts`.
- The Editorial Board is one document for all four brands (`EDITORIAL_BOARD_ID`, regions of existing People); each brand's Editorial Board page shows it through its Editorial Board block.
- Never put a `.` in a document id. Sanity gives anonymous readers access to root-path ids only, and the site reads published content without a token so it stays CDN-cacheable. A dotted id is invisible to the site. The one exception is `settings.signup-notifications` (`SIGNUP_NOTIFICATION_SETTINGS_ID` in `src/brands.ts`): dotted so the public API cannot read the team's addresses, and read on the server with the read token.
- Every content query in `src/sanity/queries.ts` takes `$brand` and filters by it. Fetching a post on the wrong brand host returns 404, never a redirect.

### Caching

`cacheComponents` is on.
`src/sanity/live.ts` holds the app's two `'use cache'` boundaries.
`cachedSanity` caches content queries with `'use cache: remote'`, so all server instances share one copy and a cold instance does not re-read Sanity.
Sanity Live tags each cached result with the documents that produced it, so publishing a WealthBriefing-only post never expires Family Wealth Report's pages.
On Production, cache expiry is triggered by the Sanity Function `functions/invalidate-tags` (`sanity.blueprint.ts`): on each change to published content it posts the sync tags to `/api/revalidate-tags`, which expires the entries that carry them. The new content shows on the next page load.
Readers' browsers on Production open no Sanity Live connection, as each one cost uncached Sanity API requests on every page view.
Preview deployments and local dev, which the Function does not reach, mount `<SanityLive>` for readers instead; their tabs only expire the tags (`src/sanity/live-actions.ts`) and never refresh.
Draft mode always mounts `<SanityLive includeDrafts />`.
`cachedUkToday` caches today's UK date for one hour and is passed to queries as `$today`.
Date-based lists, such as upcoming events and open awards, therefore roll over within an hour of UK midnight without any publish, and pages that use it revalidate hourly.
A page regeneration on Vercel bypasses every `'use cache'` entry, `'use cache: remote'` included, so a cached read in a page or layout still runs on each regeneration.
The subscribe pop-up's Country and Industry lists from Brevo are therefore not in the page: the pop-up loads them from `GET /api/subscribe-options` when it first opens.
The CDN keeps that answer for a day, and `cachedSubscribeOptions` in `src/lib/subscribe-options.ts` keeps one copy behind it, so Brevo is read about once a day per host.
The brand layout reads no date: the footer's copyright line, year included, is text from the footer document.
So only pages that read `cachedUkToday`, `cachedNow` or another hourly cache themselves revalidate hourly; the rest are regenerated when their content's tags expire.
A Brevo failure is answered as empty lists, kept for 10 minutes; the two fields are hidden until then, and a signup reads Brevo again.
It and `cachedMostViewedRanking` (GA4) use `'use cache: remote'`: one copy for all server instances, so cold instances under traffic do not each call a rate-limited API.
Most read on archive articles and in the sidebar block is one `'use cache: remote'` entry per brand holding the finished list (`src/sanity/most-read-cache.ts`), because each read of an entry is billed on every render.
The same entry holds the brand's Article page labels, so an archive article reads both at once.
It is rebuilt hourly from its sources and expires when the brand's Most read document, a post it picks or the Article page document is published.
Routes rendered per request and never stored (archive articles, the Company Engagement page with its page document, Most read on the Categories list) put `instanceMemo` (`src/lib/instance-memo.ts`) in front of the published entries every render reads, so a hot server instance reads each one about once an hour instead of on every crawler hit.
An archive article on a host that is not its canonical brand's reads that brand's settings for its link preview and publisher the same way.
The memo is keyed by every argument (brand included), is used only for published reads without stega or variant, keeps no failed read and holds a fixed number of entries.
There a publish, an unpublish included, shows up to an hour later (`INSTANCE_MEMO_TTL_MS`); a new deployment starts with empty copies. Prerendered pages always call the cached function itself, which carries its tags and life to the page.
An error thrown from inside a `'use cache'` function fails the page render even when the caller catches it, so these catch inside.
On the three editorial brands Cloudflare keeps the Categories page and its filtered views for an hour; a post that is published, changed or removed refreshes the list on that post's brands only, within about a minute: a Sanity webhook calls `/api/purge-categories`, which expires the brand's list tag at once and purges Cloudflare (`docs/infrastructure.md` section 6).
`curl` alone never expires anything.
In dev, `'use cache'` entries persist in `.next/dev/cache` across restarts; delete that folder after seeding content by script.

## 3. Architecture rules

These rules are settled.
Breaking one rebuilds the thing the architecture exists to avoid.

### Routing keys on the hostname

Middleware resolves the publication from the `Host` header.
There is no path prefix such as `/asia/`.
The client brief describes path prefixes and was superseded on 2026-08-06.
Any document older than that date describes a deleted architecture.

### Brand separation is data, not schema

One `publication` document type holds four documents.
Each carries domain, logo, colour tokens, navigation, footer, banner positions, newsletter template, analytics stream and ad unit prefix.

There are no per-brand document subtypes.
There are no per-brand datasets.
Separate datasets break the central awards and events records.
Cross-dataset references are an Enterprise feature.

### No legacy article ever enters Sanity

The 100,141 measured legacy articles ship as flat HTML on Cloudflare R2.
Editorial is forward-only from launch.

Do not model an `Article` type for legacy content.
Do not write an importer.
Do not import metadata stubs so editors can reference old articles.

### Sanity Growth is a 25,000 document hard stop

There is no overage.
Drafts count. All datasets count.
At the measured rate of about 3,100 articles per year that is roughly eight years.

Auto-retiring old articles into the static archive would hold the count flat.
It is not in scope.

### The archive is a second origin

`/archive/...` is a static rewrite to R2.
The prefix is deliberately disjoint from app routes.
This avoids a per-request precedence lookup and keeps the archive edge-cacheable.

The Next.js fallback-rewrite model was evaluated and rejected.

### Archive URLs are /archive/{id}/{slug}

The id comes first. The slug is cosmetic.
7,729 legacy URLs sit on 3,469 reused addresses.
The worst address is reused 105 times.
The collisions are distinct articles, not revisions.
A year prefix cannot separate a daily column.

### Cache keys must include the host

Brand resolves from the hostname and is trusted downstream.
Two CDNs are stacked.
If either cache key omits the host, one brand's HTML serves on another brand's domain.

Cross-brand serving is a tested area of the security assessment.
A high finding there blocks launch sign-off.
Exhaustive cache-key analysis is out of scope, so this must be right by construction.

### Search reaches the archive, listings do not

Editorial listings, category pages and author pages show post-launch content only.
Site search is different.
The archive is indexed in the same Algolia index.
A reader searching on launch day gets twenty years of results.

The Algolia index has two producers.
The export pipeline emits archive records.
The CMS syncs post-launch content on publish.
Exporter and indexer are one piece of work.

Full body text is not indexed.
Matching runs on headline, standfirst, publication, type, date, author and an extract.
Debounce is a build requirement at about 2.5 requests per search.

Every search is a billed Algolia request, and scrapers walk `/search` through every term and page.
Cloudflare puts a Managed Challenge in front of `/search` on each zone.
Readers do not see it: an invisible Turnstile widget with pre-clearance (`src/lib/turnstile.ts`) passes it in the background when the header search opens and each time results show.

### No Content-Security-Policy ships

Google Ad Manager creative loads from origins nobody can enumerate in advance.
A strict policy either degrades to `unsafe-inline` or blocks ad revenue.
This is a contractual exclusion.

The one exception is draft mode, which loads no ads.
Draft-mode responses send `Content-Security-Policy: frame-ancestors` limited to Studio and the Sanity dashboard that can host it (`next.config.ts`).

HSTS ships.
Do not set the preload flag at launch.
`next.config.ts` sends `max-age=63072000; includeSubDomains` on every path, except under `next dev`.

### Do not install @getbrevo/brevo

The official Node SDK v6.0.3 declares no licence at all.
There is no `license` field and no LICENSE file.
The contract has an IP-transfer clause and a committed licence report at handover.

Use plain `fetch` against the Brevo REST API.

### There are no user accounts

No logins, no paywall, no payments anywhere.
The only real access boundary is unpublished Sanity content.

The security assessment targets draft leakage, GROQ injection, CMS-authored `javascript:` hrefs, cross-brand page serving and DNS takeover.

## 4. Where the complexity is

### Archive extraction

Four traps compound against a legacy estate that fails silently.

- `printarticle.php` truncates body text at inline keyword links. Use `article.php/x?id=N`.
- The `iso-8859-1` meta tag is a lie. 56 of 56 sampled files decode as strict UTF-8. Pin UTF-8 at the byte level.
- The client apex-to-www 301 percent-decodes the path. Request `www` and preserve percent-encoding.
- 2,459 sitemap addresses hard-400. 3,345 silently return a different article with a 200. The silent kind reports success and appears in no error log.

### Crawl throughput is unreconciled

Two measurements from the same day disagree by about 120x.
One says about 112k ids and 5 GB in about 3 hours at 4 concurrent.
The other says the server returns empty-body 500s after roughly 5 requests in a minute.

At the lower figure the same crawl takes over two weeks.
Re-measure sustained throughput in week one before planning the export or the cutover window.

Their `robots.txt` asks crawl-delay 60 on wealthbriefing.com and 30 on the others.
Honoured literally that is 78 days.
What is needed is an agreed rate and an off-peak window, not just a waiver.

### Redirect verification can pass and still be wrong

306,641 legacy article URLs across three editorial domains.
Plus 289 URLs on clearviewpublishing.com.
Verification runs across the full baseline, not a top-N sample.

The script asserts one 301 to a live 200, with a correct canonical and no `noindex`.
It cannot assert the destination is the right article.
Correctness is defined by the generated map itself.

A systematic identifier-resolution error passes the launch gate.
It surfaces only under real traffic, after browsers cached a permanent redirect.

### Reused slugs reverse legacy behaviour

The legacy resolver serves the oldest edition of a shared address.
This is deterministic across repeated fetches.
The contract Schedule redirects to the most recent edition instead.

A parity check reports about 3,469 intentional mismatches on wealthbriefing.com alone.
Assert the new rule in the verification script, not legacy behaviour.

### Cutover mechanics

- Lower DNS TTLs to five minutes at least 48 hours before cutover. Restore after. This is a client dependency.
- "Parallel run" does not mean legacy sites keep serving. The redirects are the mechanism. Legacy infrastructure stays on standby.
- Re-run the export and the redirect baseline immediately before cutover. This catches about 14 weeks of newsroom output. Ids are sequential, so the delta is "ids above the last one crawled".

### Multi-brand forces every response dynamic

In the demo, the root layout and the home page both await `headers()`.
Content comes through `defineLive`.
Nothing prerenders and nothing ISR-caches.

Traffic is not the problem.
187,837 pageviews per month across four domains is about 0.07 requests per second.
The point is that a hostname-multiplexed app needs a deliberate caching design.
Do not inherit a 55-document prototype shortcut.

### Sanity Presentation cannot tell the brands apart

All four publications render at the same routes.
Route matching cannot know which brand a document belongs to.

The demo uses a `?brand=` query parameter and a first-match-wins `mainDocuments` filter.
This has a known defect.
Opening Presentation bare pairs the WealthBriefing preview with the Family Wealth Report home document.

The contract promises click-to-edit with live preview on all four brands.
This needs real per-hostname preview-origin resolution.

### Stega breaks brand theming in draft mode

Visual Editing embeds about 1,200 zero-width characters in every returned string.
A hex colour stops being a valid CSS colour.
Measured as a white-on-white hero inside Presentation while live sites were fine.

Clean individual values with `stegaClean`.
Never clean the whole document, or text loses click-to-edit.

### Awards and events migration

The source is WordPress, not Sanity and not the legacy PHP estate.
242 published event records. 253 including drafts.
Both ACF and Pods run side by side. Verified on the live instance 2026-09-15.

| CPT | Plugin | Shape |
| --- | --- | --- |
| Events | ACF | 78 data fields across 15 tabs, repeaters nested 3 deep, 11 `post_object` relations |
| Companies | Pods | `website_url`, `company_address`, `google_map_location`, `phone_number`, `comp_about`, `people[]`, taxonomy `company_category` |
| People | Pods | `first_name`, `last_name`, `job_title`, `email`, `photo`, `company[]`, native `content` for bio, taxonomy `people_category` |

The 2026-08-06 correction said "ACF, not Pods" and was itself an over-correction.
It read the Events screen and generalised. The earlier documents saying Pods were
describing Companies and People, which are still Pods today.

Pods matters for the export. Companies and People are ordinary CPTs edited through
`post.php`, so their scalar fields should sit in `wp_postmeta` and survive a WXR export.
The `company` <-> `person` relation is bidirectional and Pods keeps those in `wp_podsrel`,
which WXR never exports. Verify both in the export before trusting it.

The events, companies and people CPTs are not REST-exposed.
Resources are: they use the block editor, so their content, publish date and featured image come from `/wp-json/wp/v2/resource`.

Dates, venues, judges, speakers and sponsors are structured fields.
Categories, winners, finalists and previous winners are not: they are `wysiwyg` blobs,
4 of the 18 `wysiwyg` fields on the event. The Schedule commits AwardCategory and
AwardWinner as typed records, so that part is prose parsing after all. Settle it before writing schema.

Brand is not a field. It is carried by the `awards_event_programme` taxonomy, whose terms
name the publication, for example "WealthBriefingAsia Greater China Awards". The taxonomy
mixes evergreen programmes with year-specific ones as sibling terms.

The event type drives which fields apply. Three in-form notices mark the Judges and
Nominations tabs as Awards-only and the Speakers tab as Summit/Briefing-only. That matches
the `events-category` taxonomy: awards, briefings, summits, webinar.

Agenda is stored twice. `cyph_agenda` is a `wysiwyg` created 2022-07-15; `agenda_itineraries`
is a 3-level repeater created 2025-03-12. The old field was never removed, so a record may
use either. ACF field keys carry their creation timestamp in hex, which is how this is dated.

This WordPress was hit by ClickFix malware on 2026-08-20.
Scan everything imported, whatever the export date.

### Media

26,950 files against 275 real content records.
A 170-file sample came back 97% unattached to any post.

Storage is settled at 26.41 GB against a 100 GB cap.
25,380 images at 0.20 MB mean is 5.2 GB.
1,207 PDFs are 14.8 GB, which is 56% of all bytes.
42 videos are 6.3 GB. Growth is 2.6 GB per year.

Carrying everything is affordable.
The resize-on-upload argument is dead as a capacity case.
A per-record reference walk is still needed, for hygiene.

### Author metadata is present but empty

Measured on 40 archive articles.
Byline 40 of 40. Date 40 of 40. Job title 25 of 40. Firm 1 of 40.
All three together 0 of 40.

On the full archive: name 98.7%, job title 57.7%, city 28%, firm 2.8%.
Archive pages show the name, job title and city where a record has them.
The firm is never shown: the article design has no place for it.
Do not build an archive author facet around them.
The CMS author template is unaffected, because it holds post-launch content only.

## 5. Scope

### MVP

10 unique blocks, multi-brand foundation, ClearView events and awards migration, GAM foundation, signup forms to Brevo, newsletter integration, semantic search foundation.

Templates 01, 02 and 15 are MVP: group overview homepage, publication homepage, shared record listings.
16 templates total across MVP and Phase 2.

### Phase 2

Hosting behind Cloudflare, full analytics and tracking, 20 more unique blocks for 30 total, content hubs for blog and events and awards, editorial archive export to static HTML, full GAM integration, search filters and facets.

### Out of scope

- Industry intelligence layer. A database of Organisations and People linked to awards, events and articles.
- RAG answering over the archive. Search across the archive IS in base scope. Keep this distinction sharp.
- Native event registration forms.
- News feed automation for appointments.
- SEO tools, analytics and A/B tools inside the CMS.
- Multilingual support.
- Independent penetration testing and any certification.
- Archive referenceability. Editors cannot reference an archived article from any CMS page.
- A post-launch warranty period.
- On-call rota, 24/7 SRE, enterprise observability.
- Scheduled unpublish and coordinated multi-document publishing. Sanity deprecated Scheduled Publishing in October 2025. Unpublish now lives in Content Releases, an Enterprise add-on. Cover this in editor training.
- Bulk re-export after launch.
- Exhaustive cache-key analysis, DDoS and load testing.

## 6. Success criteria

| Goal | Metric | Target |
| --- | --- | --- |
| Editorial publishes independently | All page types published with no developer | Confirmed at launch acceptance |
| No SEO traffic loss | 301 to 200, correct canonical, no noindex | Full baseline: 306,641 + 289 URLs |
| Performance | Lighthouse | 90+ |
| Accessibility | WCAG | 2.1 AA |
| Analytics | Conversion events in GA4 | Working on all four brands |
| Security | High-and-above findings | Fixed and retested before launch |

The client wants commercial conversion reporting, not pageviews.
The dashboard answers how many award enquiries, event registrations, sponsorship leads and signups happened, by brand.
Publication is a GA4 custom dimension.
