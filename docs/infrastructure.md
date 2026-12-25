# Infrastructure

This document explains how traffic reaches the WealthBriefing platform.
It covers Cloudflare, Vercel, and R2.
No infrastructure is provisioned yet.
This is the plan for the engineer who provisions it later.

The platform serves four domains from one Next.js app on one Vercel project.
Cloudflare sits in front of Vercel for all four domains.
The article archive is stored in R2 and read through a Cloudflare Worker on `workers.dev`.
Next.js renders the archive pages; the Worker's only routes on the brand zones are `/files/*` (section 5, "Sanity files").

## 1. Overview diagram

```
                        Browser
                           |
                           v
              Cloudflare zone (proxy ON)
              wealthbriefing.com
              wealthbriefingasia.com
              familywealthreport.com
              clearviewpublishing.com
                           |  every path, /archive/* included
              v
       Vercel (one project, four domains attached)
              |
              v
       Next.js proxy.ts resolves brand from the Host header
              |
              |  /archive/{id}/{slug}: fetch /records/{id}
              |  /archive-media/*:     rewrite to /media/*
              v
       Cloudflare Worker on workers.dev (ARCHIVE_ORIGIN)
              |
              v
       R2 bucket (archive records and media)
```

Every request, `/archive/*` included, passes through Cloudflare and reaches Vercel.
Next.js resolves the brand from the `Host` header in `proxy.ts` and renders the page.
For an archive article it reads the record JSON from the Worker (`/records/{id}`, with `ARCHIVE_RECORDS_TOKEN`).
Archive images go through the `/archive-media/*` rewrite in `next.config.ts` to the Worker's `/media/*`.

## 2. Why one Vercel project

The tech lead asked whether this needs two or four Vercel projects.
The answer is one project for all four domains.

Separate projects would mean separate builds for identical code.
Each project would need its own environment variable set.
Each project would get its own preview URLs.
Each project would need its own deploy hooks.
None of this buys anything, because the code is the same for all four brands.

Brand is data, not code.
Brand documents live in Sanity, one per publication.
The app resolves brand per request from the hostname.
One Vercel project attaches all four domains, each with its apex and `www` hosts.
One deploy updates all four sites at once.

Vercel functions default to region `iad1`.
Pin them to `lhr1`.
The audience for all four brands is UK and Europe.
`fra1` is an acceptable alternate if `lhr1` has capacity issues.

## 3. Vercel setup

One project.

Domains attached to the project:

- `www.wealthbriefing.com` (primary)
- `wealthbriefing.com` (redirects to `www`)
- `www.wealthbriefingasia.com` (primary)
- `wealthbriefingasia.com` (redirects to `www`)
- `www.familywealthreport.com` (primary)
- `familywealthreport.com` (redirects to `www`)
- `clearviewpublishing.com` (primary)
- `www.clearviewpublishing.com` (redirects to the apex)

The primary hosts match the legacy sites.
The three publications are primary on `www`, and their apex redirects to it.
ClearView Publishing is primary on the apex, and its `www` redirects to it.
`BRANDS[key].host` in `src/brands.ts` holds each primary host, and `brandOrigin()` builds production links from it.
The app still resolves the brand from either host.

Add both hosts of each domain in Vercel.
Edit the non-primary one and set it to redirect to the primary.
Choose 301 for that redirect.
Vercel defaults to 308, but the redirect baseline asserts a 301.
The redirect keeps the path and query string.

Environment variables, set once for the project:

- `NEXT_PUBLIC_SANITY_PROJECT_ID`
- `NEXT_PUBLIC_SANITY_DATASET`
- `NEXT_PUBLIC_SANITY_API_VERSION`
- `SANITY_API_READ_TOKEN`
- `SANITY_API_WRITE_TOKEN`
- `SANITY_API_BROWSER_TOKEN`, a Viewer token of its own. Draft-mode browsers receive it for live draft updates, so it can be revoked without touching `SANITY_API_READ_TOKEN`. Empty falls back to the read token.
- `DEFAULT_BRAND`
- `NEXT_PUBLIC_SITE_ENV`
- `NEXT_PUBLIC_GTM_ENABLED`, `true` in Production only. It loads each brand's GTM container, which sends to the client's live GA4.

Function region: `lhr1`, set in project settings.
This overrides the Vercel default of `iad1`.

Preview deployments get a Vercel-generated hostname, such as `wealth-briefing-abc123.vercel.app`.
This hostname does not match any entry in `HOST_TO_BRAND`.
`proxy.ts` falls back to the `DEFAULT_BRAND` env var for unknown hosts.
Outside development (`NEXT_PUBLIC_SITE_ENV` `staging` or `production`) only `*.vercel.app` and `localhost` get this fallback; any other unknown host resolves no brand.
A reviewer can switch the brand shown on a preview through the httpOnly `brand` cookie.
The cookie is set by visiting `/api/brand/{key}`, where `{key}` is one of the four brand keys.
This is the only way to switch brand on an unknown host.
Never switch brand by query parameter.
The demo app had a `?brand=` bug that let any visitor switch brand chrome on any production domain.
That bug does not exist here, because the cookie path is only honoured on unknown hosts.
`/api/brand/{key}` returns 404 on brand hosts, so the cookie is never set there.
A trailing dot in the Host (`wealthbriefing.com.`) resolves like the plain host.

### Staging before cutover

The four live domains stay on the legacy sites until cutover.
Each brand still needs a reachable staging host on the same Vercel project.
Attach `wealthbriefing.vercel.app`, `wealthbriefingasia.vercel.app`, `familywealthreport.vercel.app` and `clear-view-financial-media.vercel.app` to the project.
This needs no DNS change, because each host is a Vercel-issued `*.vercel.app` subdomain.
Set `NEXT_PUBLIC_SITE_ENV=staging` for the staging environment.
`resolveBrandFromHost` in `src/brands.ts` matches each host to its brand through `BRANDS[key].stagingHost`.
Add these four `https://` origins to Sanity CORS origins, one per brand's staging host.
Branch preview URLs, such as `wealth-briefing-abc123.vercel.app`, still fall back to `DEFAULT_BRAND`.
Switch the brand shown on a branch preview with the `brand` cookie, as described above.

## 4. Cloudflare setup per zone

Four zones, one per domain.
Each zone needs the same configuration.

Proxy mode: ON, for every DNS record that serves traffic.
This is mandatory, not optional.
DNS-only mode passes traffic straight to Vercel with no Cloudflare logic in the path.
In DNS-only mode, the WAF and rate-limiting rules do not apply.

SSL/TLS mode: Full (strict).
This validates the certificate on the Vercel side of the connection.

DNS records per zone:

- Apex (`@`): CNAME to `cname.vercel-dns.com`. Cloudflare flattens this CNAME at the apex automatically, so this works even though apex CNAMEs are normally invalid DNS.
- `www`: CNAME to `cname.vercel-dns.com`.

Vercel serves the redirect from whichever host is not primary (see section 3).
Both records stay proxied, so the redirect still passes through Cloudflare.

Plan tier per zone:

- `wealthbriefing.com`: Free plan.
- `wealthbriefingasia.com`: Free plan.
- `familywealthreport.com`: Free plan.
- `clearviewpublishing.com`: Pro plan. Pro adds the OWASP managed ruleset, bot management, and rate limiting.

As set in the Cloudflare dashboard on 2026-12-17.

## 5. Archive on R2

One R2 bucket for the archive.
Jurisdiction: EU, set at bucket creation.
Jurisdiction cannot change after creation, so this must be correct on day one.

Object key layout: `records/{id}.json`, one record per article, plus `media/{path}` for the images and files the articles reference.
The key is the `id` alone, matching the URL rule in README §3: the `slug` in `/archive/{id}/{slug}` is cosmetic.

A single Cloudflare Worker is bound to the bucket: `infra/archive-worker/`.
It is reached on `workers.dev` only. Its origin is `ARCHIVE_ORIGIN` in the Vercel environment.

Do not add a Worker route for `/archive/*` on any brand zone.
The Worker serves only `/records/*` and `/media/*` and answers 404 to everything else.
A route on `/archive/*` would take those requests away from Next and turn every archive page, every archive sitemap file and every legacy redirect target into a 404.

Worker behaviour:

- `/records/{id}`: the record JSON, only with the `X-Archive-Token` header. 404 when unknown.
- `/media/{path}`: archive images and files, public, long-lived cache headers.
- Everything else: 404.
- The key does not depend on the Host header, so all four domains read the same archive copy from one bucket.

### Sanity files

Sanity bills file bandwidth, and its CDN is read on every download: a 68 MB magazine PDF opened 4,026 times is 29 GB.
The site therefore links its PDFs, videos and downloads as `/files/{sha1}.{ext}` on the brand host, never as `https://cdn.sanity.io/files/...` (`siteFileHref` in `src/lib/sanity-files.ts`).
Images are unaffected: they keep coming from the Sanity image pipeline.

On the brand hosts a Worker route sends `/files/*` to the archive Worker, before Vercel:

- the Worker serves the file from an R2 copy under `sanity-files/{sha1}.{ext}` in the archive bucket, with `Range`, `ETag` and a one-year immutable `Cache-Control`;
- the first request for a file copies it from the Sanity CDN into R2, so Sanity is read once per file, ever. Asset names are content hashes, so a copy never goes stale;
- `?dl=` downloads the file, `?dl={name}` under that name, as on the Sanity CDN;
- only `{40 hex}.{ext}` names of the project and dataset in `wrangler.jsonc` are served, anything else is 404;
- if the copy fails, the Worker answers a `302` to the Sanity CDN, so a file never goes missing.

Anywhere without the route (the vercel.app staging hosts, previews, localhost) the redirect in `next.config.ts` sends `/files/{name}` to the Sanity CDN.
It is a redirect, not a rewrite, so a file never streams through Vercel.

Routes, one per zone (Workers Routes → Add route, Worker `wb-archive`, failure mode "Fail open"):

- `www.wealthbriefing.com/files/*`
- `www.wealthbriefingasia.com/files/*`
- `www.familywealthreport.com/files/*`
- `clearviewpublishing.com/files/*`

Files are not brand content: any brand host serves any file of the dataset, as the Sanity CDN does, so the host rule in §6 is not at stake.
A file deleted in Sanity stays in R2: to take one down, delete `sanity-files/{sha1}.{ext}` from the bucket too.
Links to `cdn.sanity.io` already shared outside the site (social posts, ads, emails) keep reading Sanity; re-share them as `https://{host}/files/{sha1}.{ext}`.

## 6. Caching

Cloudflare Cache Rules, per zone:

- Bypass cache for everything, except the patterns below.
- Cache `/archive-media/*`. These are archive images and files, which never change once written.
- Cache `/_next/static/*`. These are Next.js build assets, safe to cache at the edge.
- `/archive/*` article pages on the three editorial zones, below.
- `/categories` pages on the three editorial zones, under "Categories pages" below.
- 302 answers to legacy `.php` addresses on the three editorial zones, under "Legacy redirects" below.

Archive article pages are rendered by Next with the brand's layout, and the article itself never changes.
Most archive traffic is crawlers asking for the same article from different data centres, so Cloudflare keeps the page.
The proxy (`src/proxy.ts`) sends `Cloudflare-CDN-Cache-Control: public, max-age=31536000` (a year, so time alone never expires it) on an article's canonical address only, and only once the Worker has returned the record.
The page's 200 goes out before the page reads the record, so a Worker failure would otherwise be cached as an error page.
That check costs one Worker call per cache miss and none on a hit.
The page reads the record again, and that read, a Sanity query or any component of the page or layout can still fail after the 200 has gone out.
Any such server error is reported to `onRequestError` (`src/instrumentation.ts`), which purges the page's own URL from Cloudflare once the response has ended (`src/lib/archive-edge-purge.ts`, Vercel environment variable `CLOUDFLARE_PURGE_TOKEN`).
Archive pages do not mount Sanity Live on any deployment: a cached page can carry the Server Action id of a long-gone build. On Production no reader page mounts it; `functions/invalidate-tags` expires the tags.
Browsers and Vercel ignore that header and keep following `Cache-Control`.

The Cache Rule on each editorial zone, placed after the bypass rule:

- Name: `Cache archive articles`.
- Expression: `(starts_with(http.request.uri.path, "/archive/") and not starts_with(http.request.uri.path, "/archive/sitemap") and http.request.uri.query eq "" and not http.cookie contains "__prerender_bypass" and not any(lower(http.request.headers.names[*])[*] eq "rsc"))`.
- Cache eligibility: Eligible for cache.
- Edge TTL: use the cache-control header if present, bypass cache if not.
- Browser TTL: respect origin.

The query and `rsc` conditions are not optional.
Next fetches the same URL for its RSC payloads, with an `RSC` header and `_rsc` in the query.
Cloudflare keys its cache on the URL and ignores `Vary`, and the proxy cannot exclude those requests itself: Next strips both from the request the proxy sees.
Without the two conditions, an RSC payload could be cached and served as the article page, or the reverse.
Test the header with `headers.names`, not `len(http.request.headers["rsc"]) eq 0`: on a request without the header that comparison is false, so the rule never matches. The editor still validates it.

Smart Tiered Cache is on for the three editorial zones, so data centres share one upper-tier copy.
Without it, roughly 30% of archive requests would come from the cache instead of about 70%: Google, Exa and OpenAI crawl from different data centres.

A cached article page keeps the header, footer and ad units it had when it was cached.
Publishing an editorial brand's header or footer document in Sanity (`header-{key}`, `footer-{key}`) purges that brand's `/archive/` by prefix (`www.{host}/archive/`), which the Free plan allows.
It purges twice, one and three minutes after the publish. Not at once, because the site's own cache of the shell expires only after the sync-tag function has run, and a page rendered before that would put the old header back.
Sanity Function `purge-archive-cache` (`functions/purge-archive-cache`, `sanity.blueprint.ts`), environment variable `CLOUDFLARE_PURGE_TOKEN`: an API token with Zone → Cache Purge on the three editorial zones, the same as in Vercel.

Nothing else expires the cached pages: Cloudflare may still drop a page nobody requests for a long time, and the next view renders it again. These changes reach the archive only after a purge by hand (Caching → Configuration → Custom Purge → Prefix `www.{host}/archive/`, on each of the three editorial zones):

- a production deploy that changes the header, footer, brand layout, `src/brands.ts`, global styles or the archive article template, unless a header or footer publish follows it;
- a change to Brand settings (logo, colours, the brand switcher, ad units under Advertising) or to the subscribe pop-up;
- a change to the brand's Article page document (the article template's labels and copy);
- a renamed page that a header or footer link points to;
- a CMS redirect added for an `/archive/` address;
- a rollback in Vercel to a deployment with another header, footer or archive template.

A change to the legacy redirect map needs a purge too, of other prefixes: see "Legacy redirects" below.

The Most read block is not on the list: a cached page keeps the list it had when it was cached, by design.

Other deploys do not need a purge. Scripts and styles are served from `/_next/static/immutable/`, one set of files shared by all deployments, and an older cached page loads its own as long as Vercel keeps the deployment that built it.
Keep production deployments for at least a year (Vercel → Settings → Deployment Retention), or purge the archive after deployments older than that are removed.

### Categories pages

The Categories page of an editorial brand (the articles list, `/categories`, with its filtered views in the query) is rendered on each request, and most requests come from crawlers asking for the same hundred or so addresses.
The proxy (`src/proxy.ts`) sends `Cloudflare-CDN-Cache-Control: public, max-age=3600` on it: GET or HEAD, a live editorial host, no draft mode, and no query parameter other than the list's own (`topic`, `region`, `category`, `sort`, `page`).
An hour, because the page's Most read and date-based blocks are rebuilt hourly anyway.

The Cache Rule on each editorial zone, placed after the bypass rule:

- Name: `Cache categories`.
- Expression: `(http.request.uri.path eq "/categories" and not http.request.uri.query contains "_rsc" and not http.cookie contains "__prerender_bypass" and not any(lower(http.request.headers.names[*])[*] eq "rsc"))`.
- Cache eligibility: Eligible for cache.
- Edge TTL: use the cache-control header if present, bypass cache if not.
- Browser TTL: respect origin.

The `_rsc` and `rsc` conditions are not optional, for the reason given for the archive rule above.
The cache key is left as it is: the host is part of it, and each brand has its own zone.

A post that is published, changed, unpublished or deleted shows on the list of the brands it is or was assigned to, and of no other, within about a minute.
A post on WealthBriefing alone refreshes WealthBriefing's list; a post on all three brands refreshes three.
A Sanity webhook calls `POST /api/purge-categories` (`src/app/api/purge-categories/route.ts`, `src/lib/categories-edge-purge.ts`), which for each of those brands:

1. expires the brand's own cache tag on the list (`categories-list:{brand}`) at once. The Sanity sync tags expire as `max`, where the next render still gets the old list once, and Cloudflare would keep that render for the hour;
2. purges `www.{host}/categories` from Cloudflare by prefix, which covers every query string.

Both steps run again a minute later, because the Sanity API CDN can lag behind the publish that fired the webhook.
The route answers before it purges: Sanity waits 30 seconds for a webhook. The wait runs on Vercel, where an idle function is billed for memory only.

The webhook, created by hand in sanity.io/manage → API → Webhooks (its secret cannot sit in a committed file):

- Name: `Purge categories cache`. URL: `https://www.wealthbriefing.com/api/purge-categories`. Dataset: `production`.
- Trigger on: Create, Update, Delete. Drafts and versions: off.
- Filter: `_type == "post"`.
- Projection: `{_id, brands, "before": before().brands, "after": after().brands}`.
- HTTP method: POST. Secret: the value of the Vercel environment variable `CATEGORIES_PURGE_WEBHOOK_SECRET` (Production).

The purge uses `CLOUDFLARE_PURGE_TOKEN`, already set in Vercel for the archive.
Prefix purges on the Free plan share one allowance of 5 a minute with a burst of 25, across the account and with the archive purge. A server instance therefore starts at most one pair of purges per brand per minute.
A bulk publish of some twenty posts or more can still empty the allowance for a few minutes; a refused purge is logged (`[purge-categories]` in the Vercel logs) and the list follows within the hour, but an archive purge in those minutes is refused too and must be repeated by hand.
Sanity retries a failed delivery twice, then drops it (sanity.io/manage → the webhook → Attempts); the list then follows within the hour.

Any other change (a category, topic or region, the page document, the header or footer, Brand settings) shows within the hour, or at once after a purge by hand of the prefix `www.{host}/categories`.
A render that fails after its 200 has gone out purges its own address, as an archive article does (`src/instrumentation.ts`).

### Legacy redirects

Legacy `.php` addresses are answered by one handler (`src/app/sites/[brand]/legacy-article/route.ts`) from the map in `data/legacy-redirects/`.
On the editorial zones a Worker answers the redirects first, with the handler's own decision, once its routes are in place: see "Worker in front of the handler" below.
Crawlers ask for the same old addresses again and again, and the answer changes only when the map or the handler does, so Cloudflare keeps the redirect.

The Cache Rule on each editorial zone, placed after the bypass rule:

- Name: `Cache legacy 302`.
- Expression: `(http.request.uri.path contains ".php")`.
- Cache eligibility: Eligible for cache.
- Edge TTL: use the cache-control header if present, bypass cache if not. Status code TTL: 302 → 31 days.
- Browser TTL: respect origin.

The handler sends its 302 with `Cache-Control: no-store`. The status code TTL overrides that at the edge only, and the browser still receives `no-store`, so only Cloudflare keeps the redirect.
A 404 for an unknown address and a 503 also carry `no-store` and have no status code TTL, so they are not cached.
The cache key includes the host and the query string: `?id=1` and `?id=2` are separate entries, and one brand's redirect is never served on another brand's domain.
`clearviewpublishing.com` has no such rule.

A cached 302 is served from the edge for up to 31 days after its target has changed. Purge by hand after:

- a change to the legacy redirect map (`data/legacy-redirects/`) or to `data/archive-moved-to-cms.json`;
- a change to the handler or to `src/lib/legacy-redirects.ts` or `src/lib/legacy-routes.ts` that alters a target;
- a new slug for a post or resource that a legacy address leads to;
- setting `LEGACY_REDIRECT_STATUS=301`: until the purge, the edge keeps answering 302.

Purge after the production deployment is live, on each of the three editorial zones: Caching → Configuration → Custom Purge → Prefix, with `www.{host}/article.php` and `www.{host}/html/article.php`, plus the prefix of any other `.php` page whose target changed (`www.{host}/section.php`, `www.{host}/html/page.php` and so on).
A prefix purge covers every query string under it.
Do not use Purge Everything: it also drops the archive article pages, which are cached for a year.
Without a purge the old redirects stay for up to 31 days.
A change to the map also needs the Worker deployed again, or it keeps answering from the old map with no expiry: see "Worker in front of the handler" below.

A CMS redirect cannot take over a legacy `.php` address: a redirect source may not contain a dot (`src/lib/cms-redirects.ts`), so these addresses are changed in the map only.

#### Worker in front of the handler

On the three editorial zones a Cloudflare Worker, `wb-legacy-redirects` (`infra/legacy-redirects-worker`), answers the redirects before the cache and before Vercel, wherever it has a route.
It is a second caller of the handler's own decision, not a second copy of it: both call `resolveLegacyRedirect` in `src/lib/legacy-resolve.ts`, and the Worker ships the same map, built into its assets from `data/` at deploy time.
`pnpm redirects:parity -- check` proves offline that the two give the same answer for every legacy URL of the baseline and of the map.

- It answers only a redirect that has a target, on a `GET` or `HEAD` to a `www` editorial host: the same status, `Location` and `Cache-Control` as the handler, plus `x-legacy-worker: hit`.
- Everything else goes to Vercel as it came: a miss (the handler renders the brand's Page not found and logs the miss), the apex host, other methods, any path under a route that is not a legacy address.
- It fails open: an error or a failed read of its data sends the request to Vercel. Only a Worker over its CPU or memory limit does not.
- A passed request goes through the zone's cache, so the `Cache legacy 302` rule above still applies to it, and is all that answers once the routes are removed.

Routes, per editorial zone, on the `www` host only. They are listed in the Worker's `wrangler.jsonc` and set by its deploy. A route pattern takes a trailing `*` only, so each legacy family is a prefix:

- `www.{host}/article.php*` and `www.{host}/html/article.php*`;
- the same two forms for `section`, `page`, `index`, `registernow`, `register`, `subscribe`, `wealthtalk`, `printarticle`, `sharearticle`, `wtawardsarchive`, `guestarticlearchive`, `wtexpertviewarchive`, `sponsporedarchive`, `archive_read` and `login`: `www.{host}/section.php*`, `www.{host}/html/section.php*` and so on.

`pnpm --filter @wb/legacy-redirects-worker routes` prints all 32 per zone from `LEGACY_PAGE_SCRIPTS` in `src/lib/legacy-routes.ts`.
No route on an apex host, on `clearviewpublishing.com` or on `/archive/*`.

To turn the Worker off, delete its routes in the dashboard (Workers Routes): the handler answers everything again at once. Remove them from `wrangler.jsonc` too, or the next deploy of the Worker restores them.

After a production deploy that changes the map, the archive data (`data/archive-index.json`, `data/archive-sitemap/`, `data/archive-moved-to-cms.json`), `src/lib/legacy-redirects.ts`, `src/lib/legacy-routes.ts`, `src/lib/legacy-resolve.ts` or a brand's host: deploy the Worker from the same commit (`pnpm --filter @wb/legacy-redirects-worker deploy:production`), then purge as above. Until then the Worker answers from the previous map.
`LEGACY_REDIRECT_STATUS` is now set in two places, the Vercel environment variable and `vars` in the Worker's `wrangler.jsonc`: change both in the same release.
The first rollout, its checks and the rollback are in `infra/legacy-redirects-worker/ROLLOUT.md`.

Everything else bypasses the Cloudflare cache and reaches Vercel.
Vercel already caches app responses through its own data cache and CDN.
Caching the same app response at both Cloudflare and Vercel, with different cache keys, is the risk described in README §4.
Two stacked caches that disagree on what varies a response can serve one brand's HTML on another brand's domain.

The invariant: every cache key must include the host.
Cloudflare includes the host in its cache key by default.
Do not add a Cache Rule that strips or ignores the host.
Vercel keys its cache by deployment, path, and host together.
As long as neither layer is reconfigured to drop the host from its key, brand separation holds at both cache layers.

## 7. Cutover checklist

This follows README §4.

1. Lower DNS TTLs to 300 seconds, at least 48 hours before cutover. Restore normal TTLs after cutover completes.
2. Cut over using 302 redirects first, not 301. This keeps the redirect reversible while destinations are unverified.
3. Confirm destinations are correct under live traffic. Only then flip the redirects to 301.
4. Re-run the export and the redirect baseline immediately before cutover. This catches new articles published since the last export, per README §4.
5. Keep legacy infrastructure on standby for 48 hours after cutover. Legacy sites do not need to keep serving traffic, but they must stay reachable in case a redirect needs correcting.

## 8. Local development

Four local hostnames, one per brand:

- `http://wealthbriefing.localhost:3000`
- `http://wealthbriefingasia.localhost:3000`
- `http://familywealthreport.localhost:3000`
- `http://clearview.localhost:3000`

Chrome resolves any `*.localhost` hostname to loopback natively.
No configuration is needed for Chrome.

Safari and `curl` do not resolve `*.localhost` automatically.
Add these lines to `/etc/hosts` for those tools:

```
127.0.0.1 wealthbriefing.localhost
127.0.0.1 wealthbriefingasia.localhost
127.0.0.1 familywealthreport.localhost
127.0.0.1 clearview.localhost
```

The Studio is a separate dev server: `pnpm studio:dev` serves it at `http://localhost:3333`, next to `pnpm dev`.
Its newsletter actions, Brevo pickers and ad unit check call the site's API on `clearview.localhost:3000`.
A schema change reaches editors only after `pnpm studio:deploy:staging` or `pnpm studio:deploy:production`; both publish to `https://wealthbriefing.sanity.studio` and differ in which site hosts the previews point at.

### Two dev modes

`pnpm dev` serves plain HTTP.
The Studio is on another origin than every brand host, so in this mode Presentation previews stay in published mode: draft mode never turns on.

`pnpm certs` once, then `pnpm dev:https` with `NEXT_PUBLIC_DEV_HTTPS=true pnpm studio:dev`, gives draft previews.
`pnpm certs` runs `scripts/dev-certs.sh`.
That script makes an mkcert certificate in `certificates/`.
The certificate covers `localhost`, `127.0.0.1`, `::1`, `*.localhost`, and each `{brand}.localhost` host by name.
The named hosts matter, because OpenSSL and most browsers reject a wildcard on a single-label parent like `*.localhost`.
The script reads the brand keys from `src/brands.ts`, so a new brand key is picked up on the next run.
It uses `mkcert` from your PATH, or the binary that Next.js already downloaded to `~/Library/Caches/mkcert/`.
The first run installs the local CA and asks for your password.
`pnpm dev:https` then starts `next dev --experimental-https` with that certificate and sets `NEXT_PUBLIC_DEV_HTTPS=true`.

### Why HTTPS is needed for previews

The Studio runs on one host and loads another brand host in an iframe, so the preview request is cross-site.
Over HTTP, `next-sanity` sets the draft-mode cookies with `SameSite=lax`, and browsers drop those on a cross-site iframe navigation.
Over HTTPS with `NEXT_PUBLIC_DEV_HTTPS=true`, the app passes `secureDevMode` and the cookies get `Secure`, `SameSite=None` and `Partitioned`.
That is the same cookie shape that production uses, so local behaviour matches production.

Sanity CORS origins to add, in the Sanity project settings:

- `http://wealthbriefing.localhost:3000`
- `http://wealthbriefingasia.localhost:3000`
- `http://familywealthreport.localhost:3000`
- `http://clearview.localhost:3000`
- `https://wealthbriefing.localhost:3000`
- `https://wealthbriefingasia.localhost:3000`
- `https://familywealthreport.localhost:3000`
- `https://clearview.localhost:3000`
- `https://www.wealthbriefing.com`
- `https://www.wealthbriefingasia.com`
- `https://www.familywealthreport.com`
- `https://clearviewpublishing.com`
