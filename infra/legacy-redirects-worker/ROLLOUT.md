# Legacy redirects Worker: rollout

Rolled out on 2026-12-18. The routes now live in `wrangler.jsonc` (`routes`), so a deploy sets all 60 of them; sections 2 to 7 record how the first rollout went, one route at a time in the dashboard, and are the procedure for a new zone or a cautious re-rollout (remove `routes` from `wrangler.jsonc` first).

Plain steps for the first rollout, the checks, the rollback and later redeploys.
`README.md` next to this file says what the Worker does.

Commands run from the repo root unless a step says otherwise.
`W` below stands for `pnpm --filter @wb/legacy-redirects-worker`.

## 1. Before you start

1. The branch with the Worker is merged and its commit is live on Vercel Production. The Worker and the site must come from the same commit: the site's handler stays the fallback and answers every miss.
2. Check out that commit. `pnpm install`.
3. `pnpm --filter @wb/legacy-redirects-worker exec wrangler login`, from the repo root (wrangler is installed in the Worker's package, not at the root), with a user who can edit Workers on the client's Cloudflare account. `wrangler.jsonc` names the account, so a deploy cannot land anywhere else. `pnpm --filter @wb/legacy-redirects-worker exec wrangler whoami` shows the login.
4. The account is on the Workers Paid plan (Workers & Pages → Plans). The Worker runs, and counts as a Worker request, on every request under its routes, those the "Cache legacy 302" rule answers from cache today included. On the Free plan the daily request cap would be reached within hours.
5. Run the parity check: `pnpm redirects:parity -- check`. It must end with `worker differences:  0`. It builds the Worker's assets on the way.

## 2. Deploy with no routes

1. `W deploy:production`. It builds the assets from `data/` and uploads the Worker `wb-legacy-redirects` with them (about 670 files, 56 MiB, the first time).
2. Note the `workers.dev` address it prints: `https://wb-legacy-redirects.<subdomain>.workers.dev`.

Nothing has changed for visitors: the Worker has no routes.

## 3. Test on workers.dev

There is no origin behind `workers.dev`, and its `Host` cannot be overridden. The Worker therefore answers there for the host named in the `x-legacy-host` header (ignored on a real zone). Set `D` to the address from step 2.

```
D=https://wb-legacy-redirects.<subdomain>.workers.dev

# A redirect: 302, the Location below, x-legacy-worker: hit
curl -si -H 'x-legacy-host: www.familywealthreport.com' "$D/printarticle.php?id=35064"
#   Location: https://www.wealthbriefing.com/archive/35064/accidental-americans-must-heed-new-us-tax-disclosure-system-withers

# The same with the marker Cloudflare appends, and by HEAD
curl -sI -H 'x-legacy-host: www.familywealthreport.com' "$D/printarticle.php/_?id=35064"

# A relative Location stays relative: Location: /contact
curl -si -H 'x-legacy-host: www.wealthbriefing.com' "$D/html/page.php?p=contact"

# A miss is passed on: 200 with the text "pass: miss" (on a zone it goes to the site)
curl -si -H 'x-legacy-host: www.wealthbriefingasia.com' "$D/article.php?id=999999999"

# The data files are not served: "pass: path", never JSON
curl -si -H 'x-legacy-host: www.wealthbriefing.com' "$D/legacy-redirects/00.json"
```

Compare the first `Location` with what the site answers today: `curl -sI 'https://www.familywealthreport.com/printarticle.php?id=35064'`.

## 4. Add one route

1. Cloudflare dashboard → the account → zone `familywealthreport.com`.
2. Left menu: **Workers Routes** → **Add route**.
3. Route: `www.familywealthreport.com/printarticle.php*`
4. Worker: `wb-legacy-redirects`.
5. Failure mode, where the form shows it: **Fail open (proceed)**.
6. **Save**.

## 5. Verify the route

```
# Answered by the Worker: 302, x-legacy-worker: hit, the same Location as in step 3, no x-vercel-id
curl -sI 'https://www.familywealthreport.com/printarticle.php?id=35064'

# A miss still gets the site's 404 page: 404, x-matched-path: /sites/[brand]/legacy-article, no x-legacy-worker
curl -sI 'https://www.familywealthreport.com/printarticle.php?id=999999999'

# The site's page body, with the brand's header and footer
curl -s 'https://www.familywealthreport.com/printarticle.php?id=999999999' | head -c 300

# Not under the route: untouched, no x-legacy-worker
curl -sI 'https://www.familywealthreport.com/categories'
curl -sI 'https://www.familywealthreport.com/sharearticle.php?id=35064'

# The apex host has no route: 301 to www from the origin, as before
curl -sI 'https://familywealthreport.com/printarticle.php?id=35064'
```

Three things can only be seen on the live zone. Check each now.

1. **Which URL the Worker receives: with the `/_` marker or without.**
   Run `pnpm --filter @wb/legacy-redirects-worker exec wrangler tail wb-legacy-redirects --format json`, then in another terminal `curl -sI 'https://www.familywealthreport.com/printarticle.php?id=35064'` (repeat it if the tail prints nothing).
   Read `event.request.url` in the output. Either form is fine, the Worker handles both; write down which one it is.
2. **A passed request reaches Vercel unchanged and is still eligible for the "Cache legacy 302" rule.**
   The miss above must answer `404` with `x-matched-path: /sites/[brand]/legacy-article` and `x-brand: familywealthreport`. A `403` from Vercel means the marker was lost on the way: delete the route (section 8) and report it.
   The same response must carry a `cf-cache-status` header with any value other than `DYNAMIC` (`BYPASS` or `MISS` for a 404): the Cache Rule still sees requests the Worker passes on.
3. **The WAF and the challenges still run before the Worker.**
   Dashboard → the account → **Trace** (Account Home → Trace), URL `https://www.familywealthreport.com/printarticle.php?id=35064`, method GET → **Send trace**. The result lists the zone's rules that matched (the URL rewrite that appends `/_`, security rules) and the Worker route.
   Then zone → **Security → Events**, filter `URI path contains printarticle.php`: requests the zone blocks or challenges keep appearing there after the route is on.

## 6. After an hour

Workers & Pages → `wb-legacy-redirects` → **Metrics**, last hour:

- **Requests**: above zero, about the number of `printarticle.php` requests the zone gets.
- **Errors**: 0. An error is passed to the origin, so visitors see none, but any count here needs a look at **Logs**.
- **CPU time**, P99: a few milliseconds. Tens of milliseconds means something is wrong.
- **Exceeded CPU / Exceeded memory** (under Errors by type): 0. These are the two failures that are not passed to the origin.

Vercel → Logs, filter `legacy redirect miss`: misses on `printarticle.php` keep arriving from `www.familywealthreport.com`, as before.

## 7. The full route list

When section 6 is clean, add the rest. One zone at a time, the same form as in section 4, checking a URL of the zone after each.
`W routes` prints this list from the site's own tables; it must match.

Zone `wealthbriefing.com`:

```
www.wealthbriefing.com/article.php*
www.wealthbriefing.com/section.php*
www.wealthbriefing.com/page.php*
www.wealthbriefing.com/index.php*
www.wealthbriefing.com/registernow.php*
www.wealthbriefing.com/register.php*
www.wealthbriefing.com/subscribe.php*
www.wealthbriefing.com/wealthtalk.php*
www.wealthbriefing.com/printarticle.php*
www.wealthbriefing.com/sharearticle.php*
www.wealthbriefing.com/html/article.php*
www.wealthbriefing.com/html/section.php*
www.wealthbriefing.com/html/page.php*
www.wealthbriefing.com/html/index.php*
www.wealthbriefing.com/html/registernow.php*
www.wealthbriefing.com/html/register.php*
www.wealthbriefing.com/html/subscribe.php*
www.wealthbriefing.com/html/wealthtalk.php*
www.wealthbriefing.com/html/printarticle.php*
www.wealthbriefing.com/html/sharearticle.php*
```

Zone `wealthbriefingasia.com`:

```
www.wealthbriefingasia.com/article.php*
www.wealthbriefingasia.com/section.php*
www.wealthbriefingasia.com/page.php*
www.wealthbriefingasia.com/index.php*
www.wealthbriefingasia.com/registernow.php*
www.wealthbriefingasia.com/register.php*
www.wealthbriefingasia.com/subscribe.php*
www.wealthbriefingasia.com/wealthtalk.php*
www.wealthbriefingasia.com/printarticle.php*
www.wealthbriefingasia.com/sharearticle.php*
www.wealthbriefingasia.com/html/article.php*
www.wealthbriefingasia.com/html/section.php*
www.wealthbriefingasia.com/html/page.php*
www.wealthbriefingasia.com/html/index.php*
www.wealthbriefingasia.com/html/registernow.php*
www.wealthbriefingasia.com/html/register.php*
www.wealthbriefingasia.com/html/subscribe.php*
www.wealthbriefingasia.com/html/wealthtalk.php*
www.wealthbriefingasia.com/html/printarticle.php*
www.wealthbriefingasia.com/html/sharearticle.php*
```

Zone `familywealthreport.com` (the first one is already there):

```
www.familywealthreport.com/article.php*
www.familywealthreport.com/section.php*
www.familywealthreport.com/page.php*
www.familywealthreport.com/index.php*
www.familywealthreport.com/registernow.php*
www.familywealthreport.com/register.php*
www.familywealthreport.com/subscribe.php*
www.familywealthreport.com/wealthtalk.php*
www.familywealthreport.com/printarticle.php*
www.familywealthreport.com/sharearticle.php*
www.familywealthreport.com/html/article.php*
www.familywealthreport.com/html/section.php*
www.familywealthreport.com/html/page.php*
www.familywealthreport.com/html/index.php*
www.familywealthreport.com/html/registernow.php*
www.familywealthreport.com/html/register.php*
www.familywealthreport.com/html/subscribe.php*
www.familywealthreport.com/html/wealthtalk.php*
www.familywealthreport.com/html/printarticle.php*
www.familywealthreport.com/html/sharearticle.php*
```

Do not add a route on an apex host, on `clearviewpublishing.com` or on `/archive/*`.
The two `article.php` prefixes carry nearly all the traffic; the others are there so every legacy family is answered the same way.

Check per zone, for example:

```
curl -sI 'https://www.wealthbriefing.com/html/article.php?id=35064'          # 302, x-legacy-worker: hit
curl -sI 'https://www.wealthbriefing.com/html/section.php?category=Awards'   # 302 to https://clearviewpublishing.com/events-category/awards/
curl -sI 'https://www.wealthbriefing.com/html/article.php?id=999999999'      # 404 from the site
curl -sI 'https://www.wealthbriefingasia.com/article.php?id=35064'           # 302, x-legacy-worker: hit
```

Repeat section 6 a day later for the whole Worker.

## 8. Rollback

Delete the routes: zone → **Workers Routes** → the route → **Delete** (or edit it and set Worker to **None**).
It takes effect at once, zone by zone, and the site answers everything as before the rollout.
The Worker itself can stay deployed: without routes it receives nothing.
Remove the same routes from `routes` in `wrangler.jsonc` as well, or the next deploy puts them back.

## 9. Redeploy

Deploy the Worker again, from the commit that is live on Vercel, after a production deploy that changes any of:

- `data/legacy-redirects/`, `data/archive-index.json`, `data/archive-sitemap/` or `data/archive-moved-to-cms.json`;
- `src/lib/legacy-redirects.ts`, `src/lib/legacy-routes.ts`, `src/lib/legacy-resolve.ts`, or a brand's host in `src/brands.ts`.

Steps:

1. Wait until the Vercel deployment is live.
2. `pnpm redirects:parity -- check` → `worker differences:  0`.
3. `W deploy:production`.
4. Purge the legacy prefixes on the three editorial zones, as docs/infrastructure.md says under "Legacy redirects". Never Purge Everything.

Between steps 1 and 3 the Worker still answers from the previous map. Keep the gap short.

To change the redirect status to 301 (or back):

1. Set `LEGACY_REDIRECT_STATUS` in Vercel (Production) and redeploy the site.
2. Set `LEGACY_REDIRECT_STATUS` under `vars` in `wrangler.jsonc` to the same value, commit it, and `W deploy:production`.
3. Purge as above.

The two must hold the same value. If only one is changed, the Worker and the site answer the same address with different statuses.

## 10. What this guide does not prove

- Nothing reminds anyone to redeploy the Worker. If the map changes on Vercel and section 9 is skipped, the Worker keeps answering hits from the previous map until it is deployed again; unlike a cache entry, this does not expire. Treat section 9 as part of every production deploy that touches the files it lists.
- The parity check compares the two sides on URLs parsed the same way. It does not cover how Cloudflare and Vercel each normalise an unusual raw URL (dot segments, backslashes, `%2F`, encoded letters) before the code sees it. After step 5, take about a hundred real legacy URLs from the zone's logs, request each on the `www` host with and without the route, and compare status and `Location`. A difference there most likely means the Worker passes the request on, which is safe, but check it.
- `passThroughOnException` was not exercised on a zone. The Worker's own `try`/`catch` passes a failed read to the site, and that path was tested locally.
- Once the routes are verified, set `workers_dev` to `false` in `wrangler.jsonc` and deploy, so the diagnostic address on workers.dev stops answering.
