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
- A report has a format, `resource.format`.
  `web`: the report is written in `body` and published on the page and as a generated PDF.
  `pdf`: the page is a landing page for a designed PDF file.
  A report without a value is `pdf`, so the migrated reports need no migration and render as before.
- `resource.body` becomes the report itself: Portable Text with chapters and blocks.
  It is rendered under the landing sections only for a `web` report with content.
  Every migrated report already holds its WordPress text in `body`, hidden, where it feeds search and Generate.
- The gate is a boundary in the text, not a pixel position.
- The PDF is a title page plus the body.
- A chart stores one table of data for every chart type, as text in one field.

## 3. Layers

Each layer depends only on the ones above it.

### 3.1 Data: one table per chart

```ts
type ChartTable = {
  series: string[]                              // column names, at least one
  rows: { label: string; values: number[] }[]   // values.length === series.length
}
```

The editor stores it as text in `chart.data` and every reader parses it once with `parseChartData`.
Pasting a range from Excel fills it without AI.
Changing the chart type never loses data.
Chart types that do not fit a table (hierarchies, flows, maps) are out of scope.

### 3.2 Chart core: `src/lib/charts/`

Pure TypeScript, no React, no Sanity imports, no drawing code.
Structure taken from the GLAS recipe (registry, one check, editor-worded errors with a path, an example per type).

- `types.ts`: `ChartTable`, `ChartTypeName`, `ChartCheck`.
- `registry.ts`: `CHART_TYPES` with `bar`, `barGrouped`, `barStacked`, `line`, `pie`, `gauge`. Each entry: `label`, `check(table, options)`, `example`.
- `check.ts`: `checkChart(type, table, options) -> { ok: true; table } | { ok: false; errors: { path: string; message: string }[] }`. Validation with `zod`. Minimums only.
- `tsv.ts`: `parseTable(text) -> ChartTable | errors`. Tab, comma or semicolon separated, first row is the series names, first column the labels, thousands separators and `%` tolerated. `parseCells` does the same for a grid already split into cells.
- `data.ts`: `parseChartData(text)`, the one reader of a stored chart.
  It detects the format: a pasted range or separated text through `parseTable`, or JSON in three shapes.
  The JSON shapes are `{"series": [...], "rows": [{"label": ..., "values": [...]}]}`, a list of row objects whose first key is the label (`[{"label": "Equities", "2025": 42}]`), and a list of lists with the column names first.
  `formatChartData(table)` writes a table back as comma separated text, `chartIssueText` turns an issue into a sentence such as "Row 3 (Cash): ...".
  The editor's words are "column" and "row", not "series".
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
| `max` | number | optional scale maximum, gauge only |
| `data` | text | the table as the editor pasted or typed it, see `parseChartData` |
| `sourceText` | text | read only: the paragraph an AI table was built from, not shown on the site |

Stored shape:

```json
{
  "_type": "chart",
  "_key": "k0005",
  "chartType": "barGrouped",
  "title": "Portfolio allocation, 2025 against 2026",
  "takeaway": "Equities gain share.",
  "data": ",2025,2026\nEquities,42,44\nFixed income,28,25",
  "prefix": "",
  "suffix": "%",
  "source": "ClearView survey of 214 firms, 2026",
  "sourceText": "Optional: the paragraph the table was built from by AI."
}
```

`max` is set only on a gauge.
A chart whose `data` does not parse or fails `checkChart` is not drawn and takes no figure number.

Object type `reportGate`: no content fields, a marker block.

`resource.body` uses a new array type `reportBody`: the members of today's `richText` plus `chart`, `reportGate` and the native Portable Text `table`.
A table that proves unstable in Studio 6.13 is dropped from v1, not worked around.

New fields on `resource`:

- `format`: string, radio, `web` ("Web report") or `pdf` ("PDF landing page"), initial value `web`, the first field. No value means `pdf`.
- `gateEnabled`: boolean, initial value false, title "Ask for details before the report". In the Report tab under the body, `web` only.
- `publication`: string, one of the three editorial brand keys, for the PDF logo. In the Header tab, `web` only.

Studio tabs, in the order an editor works:

- Header: format, title, slug, date and edition side by side, publication (`web`), standfirst, cover image.
- Download (`pdf` only): download link or form, PDF file.
- Report: the body ("Report" for `web`, "Report text, not shown on the page" for `pdf`), then the gate switch (`web`).
- Landing sections: the Generate from report text panel, then summary, key findings, methodology, gauge charts (`pdf`), insights, partner, related research.
- Executive summary page (`pdf` only).
- SEO: the page SEO, and the Executive Summary page SEO (`pdf`).

A tab is hidden when its format hides all its fields.
A hidden field keeps its value; the site ignores, for a `web` report, the download fields, the gauge charts and the Executive Summary page.
The cover image stays in both formats, as research lists and the hero use it.

New fields on `researchReportPage` (labels, required, no defaults in code): gate heading, gate text, field labels, consent text, submit label, error text, PDF button label, contents heading, and `gateList` (`brevoList`).

Queries: `RESEARCH_REPORT_QUERY` returns `format`, `body` with its blocks (a chart with its `data`, not `sourceText`), `gateEnabled`, `publication`.
The view model (`toReportBody`) parses each chart's `data` once and hands `series` and `rows` to the web and PDF renderers.
Run `pnpm typegen` after schema and query changes.

### 3.4 Input

The chart form, in order: chart type (radio) and title, key message, data, units (text before and after each value side by side, the scale maximum for a gauge), source line, original text when there is one, then a live preview drawn by the site's `Chart`.

1. By hand or by paste: the Data field is a monospace box, read as the editor types.
   Under it a status line says what it holds: "4 rows, 2 columns: 2025, 2026", or the first errors in the editor's words.
   An empty box offers "Insert example" for the chosen chart type.
   Schema validation shows the same errors on the field.
2. Text to table: when the box holds a paragraph rather than a table, the input offers "Build the table from this text".
   It calls Agent Actions Prompt; every number in the answer must occur in the text, the same rule the page-level Generate applies.
   Success replaces `data` with the table as comma separated text, keeps the paragraph in `sourceText`, and fills chart type, title, key message and units only where they are empty.
   A failed answer shows its errors and writes nothing.
3. Type suggestion: only when `chartType` is empty, from `suggestChartType`, as a "Use grouped bar" button under the data.

The page-level "Generate from report text" keeps drafting the landing fields from `body`; its panel sits at the top of the Landing sections tab, and for a `web` report it leaves out the Executive Summary page and the gauge charts.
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
