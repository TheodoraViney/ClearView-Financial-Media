# Release-day checklist

Moves wealthbriefing.com, wealthbriefingasia.com, familywealthreport.com and clearviewpublishing.com (plus fwreport.com) from the legacy sites to the one Vercel project behind Cloudflare.
Order: close the prerequisites, lower DNS TTLs 48 h ahead, refresh archive / WordPress / Algolia data, switch env and domains, flip DNS, verify, then watch for two weeks.
Legacy redirects go live as 302 and are flipped to 301 only once destinations are confirmed under live traffic.

Roles: **FR** = FocusReactive engineer, **Maksim** = FocusReactive tech lead, **client** = ClearView Financial Media.
Conventions: `$D` = date of the final export (`YYYY-MM-DD`); `records-vN` = this run's records directory (release run = `records-v10`, previous = `records-v9`).

## Status of prerequisites

| Item | Status | Owner |
| --- | --- | --- |
| CMS redirect collection (`feat/cms-redirects`) | Built, PR pending | FR |
| Non-article legacy redirects: section/page/index/register/subscribe/wealthtalk/print/share `.php` (`feat/legacy-pages`) | Built, PR pending | FR |
| Canonical-domain article redirects (one hop to the article's canonical brand host) | In progress | FR / Maksim |
| Web vitals → GA4 (`feat/web-vitals`) | In progress | FR |
| Site name / `lang="en-GB"` (`fix/site-name-lang`) | Built, PR pending; needs Sanity `brand-clearview` title → "ClearView Publishing" | FR |
| Vercel platform mitigation denying legacy `.php` paths (403 `x-vercel-mitigated: deny`) | Open | FR / Maksim |
| Algolia back on the Grow plan | Done 2026-12-08 | Client |
| Search newest first: ranking on `wb_content`, CMS resync (0.17, PR #179) | Done 2026-12-08; PR #179 to merge | FR |
| Security hardening: HSTS, host/brand resolution, redirect guards, Turnstile fail-closed, draft-mode `frame-ancestors`, Algolia id guard (PR #185) | Done 2026-12-08; HSTS seen on staging | FR |
| Sanity: separate `SANITY_API_BROWSER_TOKEN`, `SANITY_API_READ_TOKEN` rotated, old Studio tokens cleared from editors' browsers | Done 2026-12-08 | FR |
| `TURNSTILE_SECRET_KEY` on Production and Preview; forms and Presentation checked on staging | Done 2026-12-08 | FR |
| Algolia sync webhook removes unpublished and deleted posts | Done 2026-12-08 | FR |
| Archive Worker `RECORDS_TOKEN` (records refused without the token, archive pages render on staging) | Done 2026-12-08 | FR |
| GTM: no Custom HTML tags in the live versions or workspaces of the 4 containers | Done 2026-12-08 (read-only API check) | FR |
| GTM user and publish rights | Open: review in GTM → Admin → User Management | FR / client |
| Brevo: does a repeat signup for an existing contact change its attributes before the confirmation click | Open: test with own address | FR |
| WordPress media from the initial load scanned for ClickFix (delta runs since 2026-11-30 are scanned) | Done 2026-12-08: 7,140 assets, nothing malicious (flags were false positives in compressed PDF data and benign .docx forms); for 5,464 images the scan read the CDN-served copy, not the stored original | FR |
| Search Console access on all five domains | Open | Client |
| fwreport.com DNS (and registrar access for any other alias domains) | Open | Client |

---

## Phase 0. Prerequisites (T-7 days and earlier)

- [ ] **0.1 Merge pending branches.** Who: FR. Where: GitHub. Merge `feat/cms-redirects`, `feat/legacy-pages`, `fix/site-name-lang`, `feat/web-vitals`, the canonical-domain redirect branch, and any open feature PRs meant for launch. Branch each from a fresh `origin/main`. Verify: `pnpm typecheck && pnpm lint && pnpm build` on `main`; the production deployment on Vercel is green.
- [ ] **0.2 Sanity brand title for ClearView.** Who: FR (with sign-off). Where: Sanity Studio, `brand-clearview`. Set title to "ClearView Publishing". Verify: `og:site_name` and Organization JSON-LD on clearviewpublishing.com staging host show "ClearView Publishing".
- [ ] **0.3 Resolve the Vercel `.php` deny.** Who: FR / Maksim. Where: Cloudflare (client zones). Non-article legacy URLs such as `/html/section.php`, `/html/page.php`, `/index.php` answer `403 x-vercel-mitigated: deny`; this is platform mitigation, not a project firewall rule. Fix with a Cloudflare rule on the three editorial zones (Rules → Transform Rules → Rewrite URL, path only, query kept): when `ends_with(http.request.uri.path, ".php")`, dynamic path `concat(http.request.uri.path, "/_")`. The app treats `X.php/_` like `X.php` (PR #167); Vercel only blocks paths ending in `.php`. Works once traffic goes through Cloudflare. Verify: open three such URLs in a browser on a staging host (no 403, redirect lands on a 200 page), then `pnpm redirects:verify-pages` (see 4.6) with no 403 rows.
- [ ] **0.4 Search Console access and verification.** Who: client grants, FR verifies. Where: Google Search Console. For wealthbriefing.com, wealthbriefingasia.com, familywealthreport.com, clearviewpublishing.com and fwreport.com: if properties exist, add FR as Full user (keeps history); if not, create Domain properties verified by DNS TXT in Cloudflare. Verify: all five properties open for FR with "Verified" ownership.
- [ ] **0.5 fwreport.com DNS.** Who: client. Where: Cloudflare (or the registrar). Put fwreport.com in Cloudflare with proxied records ready to point at Vercel at cutover. Ask once more whether any other alias domains exist. Verify: zone active in Cloudflare; client has confirmed the alias list in writing.
- [ ] **0.6 Sanity CORS production origins.** Who: FR. Where: sanity.io/manage → API → CORS origins. Add `https://www.wealthbriefing.com`, `https://www.wealthbriefingasia.com`, `https://www.familywealthreport.com`, `https://clearviewpublishing.com` (with credentials). Studio itself is hosted at `https://wealthbriefing.sanity.studio` and needs no entry here. Verify: after cutover Presentation opens each brand's preview from the hosted Studio, and live updates arrive on a published page.
- [ ] **0.7 Seed CMS redirects for ClearView legacy pages.** Who: FR (dry run, then apply with sign-off). Where: Sanity, `redirect` documents. About 25 rows: `/acclaim/*` → edition pages, `/acclaim-awards-programme/*` → latest edition, `/cookies-policy` → `/cookie-policy`, `/partner-with-us` → `/sponsorship`, plus the decided targets for `/executive-clubs`, `/publications`, `/about/global-editorial-board`, `/clearview-awards-business-terms-and-conditions`, `/awards-submissions-saved`, `/virtual-family-office-fintech-summit-2020-replay`. Verify: `curl -sI` each source on the ClearView staging host returns one 301 to a 200 page; Studio shows no validation errors (no chains, no loops).
- [ ] **0.8 Delete test content.** Who: FR. Where: Sanity Studio. Remove `test-post-*` posts, `event-test-full`, the "TEST" resources, CMS posts that copy archive articles. Fix the BNP infographic title. Verify: header search on staging shows no test items (the Algolia webhook removes their records).
- [ ] **0.9 Remove `/dev/ui` review page** (or confirm it 404s in production). Who: FR. Where: code. Verify: `/dev/ui` returns 404 with `NEXT_PUBLIC_SITE_ENV=production`.
- [ ] **0.10 Algolia restricted write key.** Who: client creates (or grants FR admin), FR installs. Where: Algolia dashboard, `.env.local`, Vercel (Production + Preview, Sensitive). Replace `ALGOLIA_WRITE_KEY` (the Admin key) with a key limited to `wb_*` and `addObject`, `deleteObject`, `editSettings`, `settings`, `browse`; redeploy; then the client rotates the Admin key. Verify: header search answers on staging; the webhook test in 3.9 returns 200.
- [ ] **0.11 Vercel project settings.** Who: Maksim. Where: Vercel → Settings. Function region `lhr1` (not `iad1`). HSTS (`max-age=63072000; includeSubDomains`, no preload) is sent by the app from `next.config.ts`; make sure neither Vercel nor Cloudflare adds a second HSTS header or the preload flag. No Content-Security-Policy on public pages (draft-mode responses carry a `frame-ancestors`-only policy, by design). `includeSubDomains` pins every `*.clearviewpublishing.com` subdomain to HTTPS: client confirms none is served over plain http. Verify: `curl -sI` a staging page shows one `strict-transport-security` without `preload` and no `content-security-policy`; function logs show `lhr1`.
- [x] **0.11a Archive records token.** Done 2026-12-08. Who: Maksim / FR. Where: Cloudflare Worker secrets (`infra/archive-worker`), Vercel env (Production + Preview, Sensitive). Set the Worker's `RECORDS_TOKEN` secret and the same value as `ARCHIVE_RECORDS_TOKEN` in Vercel; redeploy. Until the secret is set the Worker serves records to anyone. Verify: a `/records/{id}` request to the Worker without `X-Archive-Token` is refused; an archive article still renders on staging.
- [ ] **0.11b Turnstile hostnames.** Who: FR. Where: Cloudflare → Turnstile → the site's widget → Hostnames. Can be done now. The list must hold `wealthbriefing.com`, `wealthbriefingasia.com`, `familywealthreport.com`, `clearviewpublishing.com` (a domain covers its subdomains, so `www` is included) and the `*.vercel.app` staging hosts while they are in use. A production domain missing from the list makes every form submit fail on launch day. Verify: the list reviewed; after cutover 4.13 passes.
- [ ] **0.12 Cloudflare zones.** Who: client gives access, Maksim configures. Where: Cloudflare, each of the five zones. Proxy ON for apex and `www` (CNAME `cname.vercel-dns.com`, prepared but not yet switched), SSL Full (strict), no cache rule that strips the host or covers `/api/*` or `/search`. Add a WAF skip rule for the FR verification IP and for `/api/algolia/sync`. Add rate-limiting rules counting by client IP in all zones for `/api/subscribe` and `/api/enquiry`, and on Pro zones also for `/search` and `/api/search` (the Vercel firewall rules stay as a backstop for the `*.vercel.app` hosts). **Rate-limiting rules created 2026-12-08** (clearviewpublishing.com: forms + search; the other three zones: forms). The rate-limiting rules can be created ahead of cutover: they only count requests on these paths, which the legacy sites do not serve. Plans as seen in the dashboard on 2026-12-08: **clearviewpublishing.com Pro** (2 rate-limiting rules: forms + search), **wealthbriefing.com, wealthbriefingasia.com, familywealthreport.com Free** (1 rule each: forms only; search stays limited by the Vercel firewall). Rules: forms `(http.request.uri.path in {"/api/subscribe" "/api/enquiry"} and http.request.method eq "POST")`, 5 requests / 10 s per IP, Block; search `(http.request.uri.path in {"/search" "/api/search"})`, 20 requests / 10 s per IP, Block. Cloudflare stays in front as a proxy for bot protection (Maksim, 2026-12-08), so these Cloudflare rules are the reliable per-visitor limit. Keep the Vercel firewall rules: they also cover requests that reach Vercel directly. Whether Vercel sees the real visitor IP behind Cloudflare (Verified Proxy Lite reads `CF-Connecting-IP`) is unconfirmed: test before cutover with a proxied `staging.clearviewpublishing.com` CNAME to `cname.vercel-dns.com`, added to the Vercel project. Send requests from two networks and read the client IP in Vercel → Firewall. If Vercel shows Cloudflare IPs, raise the Vercel thresholds 10–20x. For the test, set SSL Full (strict) for that hostname only (Configuration Rule), not zone-wide, so the legacy site is untouched. Vercel Bot Protection stays off behind the proxy; Cloudflare handles bots. **Open, client decision:** `docs/infrastructure.md` plans Pro on wealthbriefing.com (82% of traffic) and Free elsewhere, but Pro is on clearviewpublishing.com. Either move or add Pro on wealthbriefing.com before cutover, or update the document to the actual plans. Verify: Cache Rules list reviewed; WAF and rate-limiting rules present.
- [ ] **0.13 Rollback preparation.** Who: Maksim, client. Where: Cloudflare. Export each zone, write down the legacy origin per domain, confirm legacy TLS is valid and legacy servers will stay on standby for 48 h. Verify: zone exports and origin list saved where FR and Maksim can reach them.
- [ ] **0.14 Recovery-test sample.** Who: FR. Where: terminal. Pick ~50 legacy URLs (top organic pages from Search Console or legacy GA4, ~10 per editorial domain across eras and id/slug methods, ~5 with video or attachments, up to 10 from the client) and snapshot their legacy HTML before cutover. Verify: 50 URLs with saved HTML.
- [ ] **0.15 GTM drift check.** Who: FR. Where: terminal (Google OAuth re-login may be needed). `pnpm analytics:gtm --plan --brand <key>` for each of the four brands. Verify: 0 create, 0 update per container.
- [ ] **0.16 Tell the client what changes in GA.** Who: FR. Where: email / Slack. GA4 will count only visitors who accept cookies, so WealthBriefing numbers drop against the legacy site. Verify: acknowledged by the client.
- [x] **0.17 Algolia: Grow plan, newest-first search, CMS resync.** Done 2026-12-08; nothing to repeat on the day. Who: client (plan), FR (rest).
      1. Plan is Grow. Virtual replicas are not on Grow (Algolia answers 403), so no replica: the primary index `wb_content` ranks `typo, words, filters, custom (desc timestamp), proximity, attribute, exact, geo`. Full matches show newest first; weaker matches follow, also newest first.
      2. Applied with `bun scripts/algolia/index-records.tsx --settings --write`. Verify: "WealthBriefing Swiss External Asset Management Awards" in /search, Awards, lists 2027 first and 2021 last.
      3. `bun scripts/algolia/index-records.tsx --cms --write` (292 records). Verify: record `event-wp-46584` has `timestamp` of 2026-07-22 (its `publishedAt`), not 2027-05-13 (its start).
      4. Open: merge PR #179 (keeps the code in step with the live settings).
      5. Done 2026-12-08: sync webhook healthy, Attempts log shows 200 (failed 502 retries replayed at 10:31, a post publish at 12:06).
- [ ] **0.18 Algolia budget alert.** Who: client (account owner; billing pages are owner-only, FR gets "Access Restricted"). Where: https://dashboard.algolia.com.
      Tell the client: site search is on the usage-billed Grow plan (10K search requests a month included, then $0.50 per 1,000). A monthly budget alert flags an unexpected spike, for example from bots, before the invoice arrives.
      1. Sign in with the owner's login → **Settings** → **Billing** → **Cost Management**.
      2. Set a monthly budget of **$50**. At about 2.5 requests per search, normal use across the four sites stays well below it.
      3. Send the alert to an address someone reads (add the team address if possible).
      4. Optional: **API Monitoring** → **Usage** shows the month's search requests at any time.
      The alert only notifies; Algolia does not document it stopping search. Do not set "Max API calls per IP per hour" on the search key: the site calls Algolia from the server, so every request comes from Vercel's IPs and the limit would switch search off for everyone. Per-visitor limits sit in the Vercel firewall and, after cutover, Cloudflare.
      Verify: the client confirms the budget is set and names the alert address.

## Phase 1. T-48 hours

- [ ] **1.1 Lower DNS TTLs to 300 s.** Who: client. Where: Cloudflare (all five zones; any record not proxied). Verify: `dig +noall +answer www.wealthbriefing.com` (and each host) shows TTL ≤ 300.
- [ ] **1.2 Agree an editorial freeze** on the legacy CMS and on ClearView WordPress between the final export and DNS cutover, or plan a second delta run. Who: FR asks, client confirms. Where: email / Slack. Verify: written answer.
- [ ] **1.3 Confirm cutover window and contacts.** Who: Maksim, client. Where: Slack `#ext-fr-wealth-briefing`. Verify: date, time and who flips DNS agreed in writing.

## Phase 2. Data refresh (T-24 h to T-0, as late as possible)

Archive (internal archive refresh runbook, release-run mode, phases 1–9):

- [ ] **2.1 DB export.** Who: client-side access, FR runs. Where: phpMyAdmin (read-only, SELECT/Export only, `cms_articles` only). Record control total and `max_id`; export batches 1, 2, 3, 6, 7 (+8 if `max_id > 220000`) and `attachments.json`. Verify: rows across files = control total, max id matches, every row published.
- [ ] **2.2 Media delta.** Who: FR. Where: FTP `/cms/images/app` only; then decode attachments locally. Verify: file count ≥ previous run, only the 3 known lftp errors; attachments md5/size mismatches 0.
- [ ] **2.3 Fresh redirect baseline** from the live sitemaps (1 request per 5 s, pre-filled cache), `python3 scripts/build-baseline.py --out baseline.csv --cache <dir>`. Who: FR. Where: terminal. Verify: exit 0; row and article-row counts grew.
- [ ] **2.4 Normalise** to `records-vN` (`scripts/archive/normalize.mjs`). Who: FR. Verify: rowsIn = rowsOut = control total; no unmapped columns; mojibake 0; new and removed ids listed; 3 new records spot-checked against the live article.
- [ ] **2.5 Redirect map** (`scripts/archive/redirects.mjs`, `SNAPSHOT` set to the baseline date). Who: FR. Verify: redirects = article rows; `no-record-file` 0; unmatched = the 9 known + unpublished only; collisions resolve to the latest edition.
- [ ] **2.6 Repo data sets** on a branch from `origin/main`: `redirects:build` → `data/legacy-redirects/`, `sitemap:build` → `data/archive-sitemap/`. Who: FR. Verify: `git status` shows only `baseline.csv`, `scripts/archive/redirects.mjs`, the two data folders; `pnpm typecheck && pnpm lint` pass; the build prints about 53 case groups (keys are stored in lower case since PR #170, nothing extra to run).
- [ ] **2.7 Local verification.** Who: FR. Where: local production build on a spare port. `check-records.tsx` (0 failures), `check-legacy-sample.mjs` (300/300), full `redirects:verify --site local:<port>`. Verify: only the 3 known empty-slug failures. Plus the Search Console top pages (`gsc-top-check.mjs`, internal runbook phase 7): missed clicks not above the reference, no new miss with an id whose record exists.
- [ ] **2.8 R2 upload.** Who: FR. Where: rclone to R2 (`wb-archive`, backup to `wb-archive-backup`), short-lived token. Verify: `rclone check` on the backup = 0 differences; `rclone size r2:wb-archive/records` = previous + new ids; 2 new records fetch through the Worker with `X-Archive-Token`; rclone remote and token deleted afterwards.
- [ ] **2.9 Commit, PR, preview verify.** Who: FR. Where: GitHub, Vercel preview. One commit with baseline + map + data sets; `redirects:verify --preview --sample 2000` against the preview, plus `/html/article.php?id=<new id>&page=2` and a new slug in lower case on the WealthBriefing preview host (both redirect to the article; they need the archive Worker, so only the preview proves the id path). Verify: 2,000/2,000 pass; merge; production deployment green.

ClearView WordPress (internal WordPress refresh runbook, full scrape):

- [ ] **2.10 Extract and diff.** Who: FR. Where: wp-admin browser scripts, then `diff.mjs`. Verify: every file parses, `failed` empty, counts ≥ last snapshot; ClickFix scan has zero hits (or each accepted).
- [ ] **2.11 Create NEW, update CHANGED.** Who: FR. Where: Sanity (backup with `sanity dataset export` first). Media delta (`--check` all ok) → NEW documents (`createIfNotExists`) → CHANGED (`apply-changed.ts`, dry run then `--write`). Verify: every planned id exists; 0 dangling references; 3 new events render on staging; document count within the Sanity plan limit.
- [ ] **2.12 Close the run** (`close.mjs --apply`). Who: FR. Verify: `last-sync` points at the new snapshot and its `shasum -c` passes.

Algolia (internal Algolia runbook, phase C):

- [ ] **2.13 Index the archive delta** from `records-vN` (`bun scripts/algolia/index-records.tsx --archive --records <dir> --cms --write`, after a dry run with 0 problems). Who: FR. Where: terminal → Algolia. Verify: record count = archive records + CMS records; a newest-id article and a 2008 title both found in header search on staging.
- [ ] **2.14 Full CMS resync** (`--cms --write`). Who: FR. Verify: renamed authors/categories show in results.
- [ ] **2.15 Stale records.** Who: FR. Where: Algolia. Delete `archive-{id}` records for ids removed from the archive, if any. Verify: dashboard count matches expectation.

## Phase 3. Cutover (T-0)

- [ ] **3.1 Vercel Production env.** Who: FR. Where: Vercel → Settings → Environment Variables (Production). Set `NEXT_PUBLIC_SITE_ENV=production`; `NEXT_PUBLIC_GTM_ENABLED=true` (only after 3.8 is published); delete `NEXT_PUBLIC_SKIP_CONSENT` (and the old `NEXT_PUBLIC_ADS_SKIP_CONSENT` if still present); leave `LEGACY_REDIRECT_STATUS` unset (302). Verify: env list reviewed by a second person.
- [ ] **3.2 Redeploy Production.** Who: FR. Where: Vercel → Deployments → Redeploy (without build cache). `NEXT_PUBLIC_*` values are inlined at build, so nothing changes without a rebuild. Verify: new deployment green; on a staging host the page source shows `site_env: 'production'`.
- [ ] **3.3 Attach domains in Vercel.** Who: Maksim. Where: Vercel → Settings → Domains. Primary: `www.wealthbriefing.com`, `www.wealthbriefingasia.com`, `www.familywealthreport.com`, `clearviewpublishing.com` (apex). Redirect the other variant of each (`wealthbriefing.com`, `wealthbriefingasia.com`, `familywealthreport.com`, `www.clearviewpublishing.com`) to its primary with **301** (Vercel defaults to 308; change it). `fwreport.com` and `www.fwreport.com` → 301 to `https://www.familywealthreport.com`, path preserved. A legacy apex URL then takes two hops (apex → www → archive); this is accepted. Verify: Vercel shows every domain "Valid Configuration" once DNS moves.
- [ ] **3.4 DNS switch.** Who: client. Where: Cloudflare, each zone. Point apex and `www` at `cname.vercel-dns.com`, proxied (orange cloud). Verify: `curl -sI https://www.wealthbriefing.com/` (and each primary) answers from Vercel (`server: Vercel`, `cf-ray` present).
- [ ] **3.5 Host redirects.** Who: FR. Where: terminal. `curl -sI` the non-primary host of each domain with a path and query. Verify: one 301 to the primary host, same path and query; `fwreport.com/<path>` → 301 to `https://www.familywealthreport.com/<path>`.
- [ ] **3.6 TLS.** Who: FR. Verify: valid certificates on all ten hosts (`curl -sI https://<host>` no TLS error).
- [ ] **3.7 Studio on production.** Who: FR. Where: terminal, then `https://wealthbriefing.sanity.studio`. Run `pnpm studio:deploy:production` so Studio previews point at the live hosts instead of the staging hosts (same Studio address). Verify: login works; `https://clearviewpublishing.com/studio` redirects to the hosted Studio; Presentation previews each of the four brands on its live host.
- [ ] **3.8 GTM publish.** Who: FR. Where: tagmanager.google.com, account ClearView Publishing, each of the 4 containers (WB GTM-N289V7M, WBA GTM-TL59BQC, FWR GTM-MCCMFH8, CV GTM-N9LBW5C). Workspace `focusreactive-analytics` → Submit → answer "Do not add" to the account-link prompt → Publish. The Network GA4 property (G-6CTZQHSNL3) has no container of its own: its tags are inside these four. Then set `NEXT_PUBLIC_GTM_ENABLED=true` and redeploy (3.1–3.2). Verify: each container's live version is the new one; GTM loads on all four live domains.
- [ ] **3.9 Algolia webhook to production.** Who: FR. Where: sanity.io/manage → project → API → Webhooks (https://www.sanity.io/organizations/onszptrgf/project/hcxqlh4h/api/webhooks) → "Algolia search sync".
      The URL is the **staging** host today: `https://clear-view-financial-media.vercel.app/api/algolia/sync`. Change it before 5.2 (a 301 on the staging host would break the webhook's POST).
      1. Edit → URL `https://clearviewpublishing.com/api/algolia/sync` (any brand host works; `/api` is outside the brand proxy). Change nothing else: dataset `production`, triggers create/update/delete, filter `_type in ["post", "conferenceEvent", "awardsProgramme", "resource"]`, projection `{_id}`, drafts and versions off, secret unchanged. Save.
      2. Cloudflare (check, usually nothing to change): a 403 or an HTML challenge in the Attempts log means WAF / Bot Fight Mode blocked Sanity → Security → WAF → Custom rules → URI path equals `/api/algolia/sync` → Skip. Caching → Cache Rules: no rule may cover `/api/*`.
      3. Test: publish a test post with a unique word → Attempts log 200 → it appears in header search on a live domain within ~1 min → delete it → it disappears.
      4. No re-index: records hold no domains, links are built per host at query time. Vercel Production env already has the `ALGOLIA_*` variables.

## Phase 4. Cutover-day verification

- [ ] **4.1 robots.txt.** Who: FR. `curl https://<primary>/robots.txt` on all four primaries. Verify: `Allow` for crawlers, a `Sitemap:` line on the primary host, `Disallow: /search`, `/studio` kept out.
- [ ] **4.2 SEO checklist.** Who: FR. `pnpm seo:check --origin production`. Verify: no failures on any brand (canonicals on the primary host, sitemap index valid, `llms.txt`, 404 status).
- [ ] **4.3 Article redirects, sample.** Who: FR. Where: terminal (WAF skip for the FR IP in place). On `main` today `--site live` targets the apex (`https://{domain}`), so pass the primary hosts explicitly:
      `pnpm redirects:verify -- --map ~/wb-archive-data/redirects-$D/redirects.csv --site wealthbriefing.com=https://www.wealthbriefing.com,wealthbriefingasia.com=https://www.wealthbriefingasia.com,familywealthreport.com=https://www.familywealthreport.com --sample 2000 --concurrency 4`
      Verify: 2,000/2,000 pass (302, target 200, no `noindex`, canonical matches).
- [ ] **4.4 Article redirects, full run.** Who: FR. Same command without `--sample`. Verify: only the 3 known empty-slug failures.
- [ ] **4.5 Apex legacy URLs.** Who: FR. `curl -sIL` 10 legacy apex URLs (e.g. `https://wealthbriefing.com/html/article.php/...`). Verify: the chain ends on the archive page with 200; record the hop count (one hop is the contractual target).
- [ ] **4.6 Non-article legacy URLs.** Who: FR. `pnpm redirects:verify-pages --site wealthbriefing.com=https://www.wealthbriefing.com,wealthbriefingasia.com=https://www.wealthbriefingasia.com,familywealthreport.com=https://www.familywealthreport.com,clearviewpublishing.com=https://clearviewpublishing.com` (run with `NEXT_PUBLIC_SITE_ENV=production` in `.env.local`, so ClearView targets resolve to the production host). Verify: no failures, no 403; filtered-category warnings only.
- [ ] **4.7 ClearView legacy pages.** Who: FR. `curl -sI` the 289 clearviewpublishing.com baseline URLs (or a spread incl. `/events/{slug}/`, `/acclaim/*`, `/resource/{slug}/`). Verify: 200 or a single 301 to a 200; no 308.
- [ ] **4.8 Archive recovery test (~50 URLs).** Who: FR. Where: the sample from 0.14. Verify per URL: one redirect → 200, no `noindex`, canonical = destination, title/date/author/body match the legacy snapshot (≥ 90 % body overlap), header search finds it by title. Report kept for sign-off.
- [ ] **4.9 Cross-brand caching spot check.** Who: FR. Request the same path on two brand hosts (e.g. `/`, `/categories`, `/search?q=wealth`, an `/archive/...` URL, `/api/search?q=...`) twice each. Verify: each host always returns its own brand (logo, title, canonical); `x-vercel-cache` hits never cross brands.
- [ ] **4.10 Analytics.** Who: FR. Where: GA4 Realtime + DebugView. On each live domain accept cookies, browse, sign up to the newsletter. Verify: `page_view` with `publication` in Realtime on the brand property and on the Network property; `newsletter_signup` appears; no hits before consent.
- [ ] **4.11 GA4 config incl. web vitals.** Who: FR. `pnpm analytics:ga4 --plan`, then `pnpm analytics:ga4 --apply` (all brands and `--brand network`). Verify: `--plan` re-run shows nothing to change; `web_vitals` custom definitions listed in GA4 Admin → Custom definitions; web-vitals events in DebugView.
- [ ] **4.12 Ads and consent.** Who: FR. Verify: without consent no ads and no video embeds load; after "Accept" GAM slots fill and embeds play.
- [ ] **4.13 Forms.** Who: FR. Submit subscribe, contact and sponsorship forms once per brand. Verify: contacts arrive in Brevo; notification emails sent; Turnstile passes.
- [ ] **4.14 Submit sitemaps.** Who: FR. Where: Search Console, each primary host property. Submit `/sitemap.xml`; check the child files are fetched. Do not remove the legacy sitemaps from the properties for ~4 weeks. Verify: status "Success" per sitemap.

## Phase 5. Same day, once stable

- [ ] **5.1 CookieYes dashboard.** Who: FR. Where: CookieYes, each of the four sites. Google Consent Mode (GCM) on, banner copy checked, run a cookie scan on the live domain. Verify: banner shows on each live domain; scan lists categories; consent update reaches GTM.
- [ ] **5.2 Staging `*.vercel.app` hosts.** Who: Maksim. Where: Vercel → Domains. Once production is stable, 301 `wealthbriefing.vercel.app`, `wealthbriefingasia.vercel.app`, `familywealthreport.vercel.app`, `clear-view-financial-media.vercel.app` to their primary hosts (or confirm they send `X-Robots-Tag: noindex`). Verify: `curl -sI` each returns 301 to the primary host or carries `noindex`.
- [ ] **5.3 Dashboard link.** Who: FR. Where: Looker Studio, `docs/analytics.md`. Replace "Dashboard: link to be added" with the Looker Studio link; share with the client as Viewer once data shows. Verify: link opens for the client.

## Phase 6. After cutover (+1 to +14 days)

- [ ] **6.1 Redirect misses.** Who: FR. Where: Vercel → Logs, search `legacy redirect miss`. Daily for the first week. Verify: every miss explained or fixed (map entry or CMS redirect). A miss with `id=N` whose article is in the archive is a bug in the id fallback, not a missing map entry.
- [ ] **6.2 Search Console Page indexing** on day 1, 3, 7 and 14. Who: FR. Where: Search Console, five properties. Verify: no growth in "Not found (404)", "Redirect error" or "Excluded by noindex" for migrated URLs.
- [ ] **6.3 Restore DNS TTLs** to their normal values. Who: client. Where: Cloudflare. Verify: `dig` shows the restored TTL.
- [ ] **6.4 Legacy standby.** Who: client. Keep the legacy servers reachable for 48 h after cutover, then release them. Verify: confirmed in writing before shutdown.
- [ ] **6.5 Algolia usage.** Who: FR. Where: Algolia → Monitoring / Usage, daily for a week. Verify: search requests and record count within plan; crawlers not hitting `/search`.
- [ ] **6.6 Flip legacy redirects to 301.** Who: FR. Where: Vercel → Production env. Once destinations are confirmed under live traffic (clean miss logs, Search Console clean), set `LEGACY_REDIRECT_STATUS=301` and redeploy. Never flip before confirmation: browsers cache a 301. Verify: `pnpm redirects:verify -- --status 301 --site <primary hosts as in 4.3> --sample 500` passes, then the full run; `redirects:verify-pages --status 301` passes.
- [ ] **6.7 Hand over Algolia key rotation and GA dashboard ownership.** Who: FR, client. Verify: client owns the Admin key and the dashboard.
- [ ] **6.8 Remove development origins from Sanity CORS.** Who: FR. Where: sanity.io/manage → API → CORS origins. At handover delete the `http://` and `https://{brand}.localhost:3000` and `http://localhost:3333` entries on the production project (any process on an editor's machine on those ports could use their Sanity session). Verify: only the four brand origins, the staging hosts still in use, and the hosted Studio remain.

## Rollback (per domain)

1. Client points that brand's apex and `www` records in Cloudflare back to the legacy origin recorded in 0.13 (proxied records switch almost instantly).
2. Maksim disables any Cloudflare Worker route for `/archive/*` on that zone.
3. FR resubmits the legacy sitemap in Search Console and notes the GA4 gap.
4. While redirects are still 302, nothing is cached in browsers; after the 301 flip, cached redirects persist (up to a day for `max-age=86400`).
5. Data: R2 records restore by re-uploading the previous `records-vN`; repo data sets by `git revert` + redeploy; Sanity by the backup from 2.11.
