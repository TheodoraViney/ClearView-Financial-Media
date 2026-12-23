# Legacy redirects Worker

Cloudflare Worker that answers the redirects of legacy `.php` addresses on the three editorial domains at the edge, before the Cloudflare cache and before Vercel.
The site keeps its own handler (`src/app/sites/[brand]/legacy-article/route.ts`) and answers everything the Worker does not.

## What it answers

One case only: a `GET` or `HEAD` on `www.wealthbriefing.com`, `www.wealthbriefingasia.com` or `www.familywealthreport.com` for a legacy address that has a target.
The response is the site's own:

- the same status (`302`, or `301` when `LEGACY_REDIRECT_STATUS` is `301`);
- the same `Location`, absolute for a target on a brand's origin and relative for one on the request's host;
- the same `Cache-Control` (`no-store` on a 302, `public, max-age=86400` on a 301), and no body;
- `x-brand`, `Referrer-Policy`, `Strict-Transport-Security` and `X-Content-Type-Options` as the site sends them;
- `x-legacy-worker: hit`, which only the Worker sends, to tell who answered.

Everything else is passed to the origin as it came, with `fetch(request)`:

- a miss: the site renders the brand's Page not found and writes its `legacy redirect miss` log line;
- an address the site's proxy does not hand to its handler (anything else under a route prefix, a path with `//`);
- the apex host (the origin redirects it to `www`), ClearView Publishing and any other host;
- any other method;
- a failed read of the data, and any error.

## One copy of the rules

The Worker bundles the site's own source files; it holds no redirect logic of its own.

| What | Where |
| --- | --- |
| Where a legacy URL leads | `resolveLegacyRedirect` in `src/lib/legacy-resolve.ts`, called by the site's handler and by the Worker |
| Which paths are legacy addresses | `isLegacyRedirectPath` in `src/lib/legacy-routes.ts`, called by the site's proxy and by the Worker |
| Hosts and origins | `BRANDS` in `src/brands.ts` |
| The map | `data/legacy-redirects/`, copied byte for byte into the Worker's assets |
| The archive lookup | `assets/archive/`, written from `data/archive-index.json` and `data/archive-sitemap/` with the site's own lookups |
| Articles moved to the CMS | `data/archive-moved-to-cms.json`, bundled through `src/lib/archive-moved.ts` |

`pnpm build:assets` writes `assets/` from the repo's `data/`. It is not committed: every deploy builds it from the commit being deployed, so the Worker and the site ship the same map.
The files are static assets of the Worker, read through the `ASSETS` binding. `run_worker_first` keeps them private: no URL serves one.
A file is read when a request first needs it and kept, parsed, in the isolate: at most 128 map shards (about 37 MB) and 256 archive lookup files (about 15 MB) of the 128 MB an isolate has.

`wrangler.jsonc` fixes `NEXT_PUBLIC_SITE_ENV` to `production` at build time, so targets are built on the live origins.
`nodejs_compat` gives the Worker `node:crypto`, which `legacyShard` uses to name the shard of a key.

## Parity check

`pnpm redirects:parity -- check` (from the repo root, offline) builds the assets and runs every legacy URL it can find through both the site's handler and the Worker's `decide`: the baseline, every key of the map, every article id as a print view and a synthetic set of spellings.
The Worker must answer each redirect with the same status, `Location` and `Cache-Control`, and pass everything else.
It exits 1 on any difference. Run it after any change to the files in the table above.

To compare against another commit, record that commit's answers and check against them (`scripts/legacy-redirects-parity.ts` has the options):

```
# in a checkout of the commit to compare against, with this script copied into its scripts/
bun scripts/legacy-redirects-parity.ts record --out /tmp/oracle.jsonl
# in the working tree
pnpm redirects:parity -- check --oracle /tmp/oracle.jsonl
```

## Run locally

From the repo root:

```
pnpm install
pnpm --filter @wb/legacy-redirects-worker dev     # http://localhost:8789
```

`dev` builds the assets and runs with `--local`: nothing talks to a Cloudflare account.
Locally there is no origin to pass a request to, so `dev` runs the Worker under a `workers.dev` host name, where it gives the diagnostic answer described below.

```
curl -i -H 'x-legacy-host: www.familywealthreport.com' 'http://localhost:8789/printarticle.php?id=35064'
curl -i -H 'x-legacy-host: www.wealthbriefing.com' 'http://localhost:8789/html/page.php/_?p=contact'
curl -i -H 'x-legacy-host: www.wealthbriefing.com' 'http://localhost:8789/html/article.php?id=999999999'
```

## Test on workers.dev

On its `workers.dev` address the Worker has no origin behind it.
There it answers what it would do on the host named in the `x-legacy-host` request header: the redirect itself, or `200` with one line of text, `pass: {reason}`, and `x-legacy-worker: pass`.
On a zone route the header is ignored.

## Routes

`wrangler.jsonc` lists the routes (`routes`), 20 per editorial zone, and a deploy sets exactly those. `pnpm routes` prints the same list from the site's own tables; the two must match.
`pnpm --filter @wb/legacy-redirects-worker routes` prints the list from the site's own tables: 20 prefixes per editorial zone, on the `www` host only.
A route pattern takes a trailing `*` only, so each legacy address family is one prefix.
No route on `/archive/*`, on the apex hosts or on `clearviewpublishing.com`.

## Deploy, turn off, change

`ROLLOUT.md` has the first rollout step by step.

- Deploy: `pnpm --filter @wb/legacy-redirects-worker deploy:production`, from the commit that is live on Vercel.
- Turn off: delete the Worker's routes on the zone. The site answers everything again at once.
- After a production deploy that changes the map, the archive data, `data/archive-moved-to-cms.json`, `src/lib/legacy-*.ts` or the hosts in `src/brands.ts`: deploy the Worker from the same commit, then purge as docs/infrastructure.md says under "Legacy redirects".
- `LEGACY_REDIRECT_STATUS` lives in two places, the Vercel environment variable and `vars` in `wrangler.jsonc`. Change both in the same release and deploy both, or the edge and the site answer with different statuses.

## Fail open

- All of the Worker's logic runs inside one `try`; an error sends the request to the origin.
- `ctx.passThroughOnException()` does the same for an error outside it.
- Neither covers a Worker that exceeds its CPU or memory limit: Cloudflare then answers with its own error page. The Worker reads at most a few small files per request, and the caches above bound its memory; watch "Exceeded resources" in the Worker's metrics after a rollout.
- Set the routes' failure mode to "Fail open" where the dashboard offers it.

## Logs

Workers Logs are on with one request in twenty sampled. A hit writes no line of its own; an error does.
Misses are logged by the site, as before. Hits no longer reach Vercel, so they are absent from its logs.

## Types

`worker-configuration.d.ts` is generated by `pnpm --filter @wb/legacy-redirects-worker types` (`wrangler types`).
Re-run it after changing `wrangler.jsonc` or `compatibility_date`.
`pnpm --filter @wb/legacy-redirects-worker typecheck` checks the Worker, the shared sources it bundles included.
`pnpm --filter @wb/legacy-redirects-worker bundle` builds it without deploying (`wrangler deploy --dry-run`).
The root app's `tsconfig.json` and ESLint config exclude `infra/`.
