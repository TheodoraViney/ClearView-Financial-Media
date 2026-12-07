# Research report v2: report body, charts, email gate, PDF

Status: agreed direction, in build on `feature/research-report-v2`.
This file is the contract for the work.
Names and paths below are fixed so that parallel work lines up.

## 1. Why

The client stops publishing research reports on Issuu.
A new report is published as a web page on the existing template (`/resource/{slug}`, ClearView host only).
The sponsor's report goes live on 2026-01-12.
The 12 migrated reports keep their designed PDFs and must look exactly as today.

The current page is a landing page for a report that lived in a PDF.
The page now is the report, so the report gets a body.

## 2. The idea

- The landing fields stay as they are (summary, key findings, gauges, insights, methodology, partner). They are the open teaser.
- `resource.body` becomes the report itself: Portable Text with chapters and blocks. It is rendered under the landing sections only when `showReport` is on and it has content. Every migrated report already holds its WordPress text in `body`, hidden, so the switch is off by default.
- The gate is a boundary in the text, not a pixel position.
- The PDF is a title page plus the body.
- A chart stores one table of data for every chart type, in native Sanity fields.

## 3. Layers

Each layer depends only on the ones above it.

### 3.1 Data: one table per chart

```ts
type ChartTable = {
  series: string[]                              // column names, at least one
  rows: { label: string; values: number[] }[]   // values.length === series.length
}
```

Pasting a range from Excel fills it without AI.
Changing the chart type never loses data.
Chart types that do not fit a table (hierarchies, flows, maps) are out of scope.

### 3.2 Chart core: `src/lib/charts/`

Pure TypeScript, no React, no Sanity imports, no drawing code.
Structure taken from the GLAS recipe (registry, one check, editor-worded errors with a path, an example per type).

- `types.ts`: `ChartTable`, `ChartTypeName`, `ChartCheck`.
- `registry.ts`: `CHART_TYPES` with `bar`, `barGrouped`, `barStacked`, `line`, `pie`, `gauge`. Each entry: `label`, `check(table, options)`, `example`.
- `check.ts`: `checkChart(type, table, options) -> { ok: true; table } | { ok: false; errors: { path: string; message: string }[] }`. Validation with `zod`. Minimums only.
- `tsv.ts`: `parseTable(text) -> ChartTable | errors`. Tab, comma or semicolon separated, first row is the series names, first column the labels, thousands separators and `%` tolerated.
- `suggest.ts`: `suggestChartType(table) -> ChartTypeName`, a deterministic rule on the table shape.
- `format.ts`: `formatChartValue(value, { prefix, suffix })`.
- Tests with `bun test` beside the code: each example passes, data one below each minimum fails with the expected path and message, the TSV parser cases.

`checkChart` is the only gate: Studio validation, the AI answer, the web renderer and the PDF renderer all call it.
A chart that fails is not drawn and never breaks a page.

### 3.3 Content model

Object type `chart` (schema file `src/sanity/schema/objects/chart.ts`):

| Field | Type | Notes |
| --- | --- | --- |
| `chartType` | string, list from the registry | required |
| `title` | string | required, the figure caption |
| `takeaway` | text | optional, one sentence |
| `source` | string | optional, the source line |
| `prefix`, `suffix` | string | units, for example `%` or `US$bn` |
| `max` | number | optional scale maximum, used by gauge |
| `series` | array of string | column names |
| `rows` | array of `chartRow` `{ label: string, values: number[] }` | |
| `sourceText` | text | raw input the data came from, not shown on the site |

Object type `reportGate`: no content fields, a marker block.

`resource.body` uses a new array type `reportBody`: the members of today's `richText` plus `chart`, `reportGate` and the native Portable Text `table`.
A table that proves unstable in Studio 6.13 is dropped from v1, not worked around.

New fields on `resource`:

- `showReport`: boolean, initial value false. Publishes the body on the page and as a PDF.
- `gateEnabled`: boolean, initial value false. In the Download group.
- `publication`: string, one of the three editorial brand keys, for the PDF logo. In the Header group.

New fields on `researchReportPage` (labels, required, no defaults in code): gate heading, gate text, field labels, consent text, submit label, error text, PDF button label, contents heading, and `gateList` (`brevoList`).

Queries: `RESEARCH_REPORT_QUERY` returns `body` with its blocks, `gateEnabled`, `publication`.
Run `pnpm typegen` after schema and query changes.

### 3.4 Input

1. By hand or by paste: the chart's Studio input has a paste box that runs `parseTable`, shows errors by path and a live preview of the chart.
2. Text to table: a button in the same input calls Agent Actions Prompt with the pasted text and returns a table. Every number in the answer must occur in the pasted text, the same rule the page-level Generate already applies. A failed answer shows its errors and writes nothing.
3. Type suggestion: only when `chartType` is empty, from `suggestChartType`.

The page-level "Generate from report text" keeps drafting the landing fields from `body`.
Its source text now includes the chart tables, so its number check sees the figures.

Claude through the Sanity MCP writes the same fields.
It saves drafts only and a person publishes from the Studio.

### 3.5 Rendering

Web, `src/components/charts/`:

- `Chart.tsx`: checks the data, picks the renderer, wraps it in `ChartFrame`. Renders nothing when the check fails. Strips stega from values that go into attributes or measurements.
- `ChartFrame.tsx`: figure with number, title, takeaway, chart, legend, source and a "View data" table that stays in the markup when collapsed.
- Renderers on `@nivo/*`, every package pinned to the same exact version, loaded with `next/dynamic`. Colours by position from a palette built on the brand tokens. Motion off under `prefers-reduced-motion`.
- `gauge` reuses the existing `ResearchChartGauges` component.

Report page:

- The body is rendered under the landing sections with the article rich text renderer, extended with the new blocks.
- A chapter is an `h2`. The section menu gets the chapters.
- Figures are numbered in order.

PDF, `GET /resource/{slug}/pdf` (route handler under `src/app/sites/[brand]/resource/[slug]/pdf/`):

- `@react-pdf/renderer`, no headless browser.
- A4: title page (publication logo, partner logo, title, edition, date), running header with both logos, page numbers, contents from the chapters, the body.
- Charts are the same Nivo components rendered on the server to static SVG, placed in the PDF as vector when a small SVG-to-react-pdf mapping holds, else as PNG.
- Onest as static font files committed to the repo, with their licence.
- 404 for a report without a body. ClearView host only. `noindex` header.

### 3.6 Gate

- Client side: the locked part is blurred and inert, a form sits over it, the unlock flag is kept in `localStorage` per report.
- The boundary: everything after the `reportGate` block. With no such block, the whole body.
- The page stays fully static.
- This is lead capture, not protection. The content is readable through the public Sanity API whatever the gate does, and the plan says so to the client. Real protection later is moving `body` to a private document.
- `POST /api/report-access`: same-origin check, honeypot, Turnstile, field validation, as `src/lib/subscribe-server.ts` does. Brevo `upsertContact` with plain `fetch`: first name, last name, company, source naming the report, the list from `gateList`. No double opt-in before unlocking.
- Analytics: `report_unlock` with `report`, a key event, in `src/lib/analytics.ts`, `scripts/analytics/config.ts` and `docs/analytics.md`.
- The PDF button is shown in the unlocked state when the gate is on.

## 4. Rules for the build

- Read `README.md` and `CLAUDE.md` first. Next.js 16 differs from older versions: read the guide in `node_modules/next/dist/docs/` before using an API.
- No em dash anywhere. English only in code, comments and docs.
- No comments by default. At most one per function, and only for a why the code cannot show.
- Do not install `@getbrevo/brevo`. Every new dependency needs a declared licence; name it in the hand-back.
- Never put a `.` in a document id.
- Stega: clean single values, never whole documents.
- A report without a body and with the gate off must render exactly as before.
- Leave `pnpm typecheck` and `pnpm lint` clean. Run what you build and report the output.
- Stay inside the files of your task. Do not commit; the lead commits.

## 5. Not verified yet

- `@react-pdf/renderer` bundled by Next 16 on Vercel.
- Paste from Word into the body.
- Whether Sanity MCP `documents_validate` runs custom validation rules.
- That the 2026-01-12 report fits chapters and blocks.

## 6. Estimate

27 to 34 hours for one engineer with an AI coding agent.
