# Service pulse

A small operations dashboard for the supplied 30-day service usage snapshot. It serves a plain HTML/CSS/JavaScript page and a Node.js API. No package install, build step, database, or environment variables are required.

**Live demo:** https://service-pulse-ops-8f29b1.buoyantpetunia32.chatgpt.site

## Run

Requires Node.js 20 or newer.

```sh
npm start
```

Open `http://localhost:3000`. Set `PORT` if 3000 is already in use. Run checks with `npm test`.

The hosted version runs the same data handling and endpoints in a Cloudflare Worker. `npm run build:site` produces its self-contained worker artifact from the checked-in data, page, and `lib/data.js`.

## API

- `GET /api/dashboard` returns summary metrics, daily error rate, service breakdown, week-over-week signal, and data quality counts.
- `GET /api/usage` returns the cleaned daily records and data quality counts.
- Both endpoints accept `service`, `from`, and `to` query parameters. Dates are inclusive ISO dates. Invalid filters return HTTP 400.

For example: `/api/usage?service=search&from=2026-10-20&to=2026-10-30`.

## How to read it

Total requests, error rate, and known spend reflect the selected service and dates. Error rate is **sum of errors / sum of requests**, so high-volume days carry the correct weight. The signal compares the latest seven available calendar days with the seven before them and only appears when a service has all 14 observations. A rise of at least 0.20 percentage points is flagged. The table lists service error rates for the selected period, recent change in percentage points, and each service's latest reported p95. Service p95s are never averaged into a misleading overall p95.

The source is a historical snapshot ending 2026-10-30, so the page does not imply these are live metrics.

## Data handling

The source has 241 rows. The app uses 239:

- One exact `payments-api` row on 2026-10-12 is duplicated. The second copy is removed.
- A lone `Payments-API` row on 2026-10-19 has metrics that resemble `web-gateway`, whose observation is missing that day. Its actual service cannot be established from this file, so the row is quarantined rather than silently reassigned. This leaves one missing service-day.
- Two missing `p95_ms` values remain unknown and appear as blank when relevant.
- One negative `search` cost is treated as unknown, not subtracted from spend. Spend is labeled **known spend**, with incomplete coverage stated in the KPI and marked in the table.
- Rows with invalid core request or error fields would be rejected. Date and service filters are validated by the API.

These choices favor trustworthy decisions over filling gaps with guesses. The data quality note on the page keeps the caveats visible.

## With more time

I would add a source-side reconciliation workflow for ambiguous rows so an operator can review and approve corrections, then preserve the original and corrected values for audit.
