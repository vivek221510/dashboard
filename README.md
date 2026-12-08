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

- `GET /api/dashboard` returns summary metrics, daily error rate, service breakdown, week-over-week impact, and data quality details.
- `GET /api/usage` returns the cleaned daily records and data quality counts.
- Both endpoints accept `service`, `from`, and `to` query parameters. Dates are inclusive ISO dates within the source period. Invalid filters return HTTP 400.

For example: `/api/usage?service=search&from=2026-10-20&to=2026-10-30`.

## Morning workflow

Start with the ranked service breakdown and the estimated excess failures. **Inspect service** or click a service name to see its daily requests, errors, rate, reported p95, and known cost. **Latest 14 days** gives one complete week-over-week window; **Full period** restores the 30-day view while keeping the service filter. The address bar retains service and date filters, and **Copy view link** shares the exact view. Browser back and forward restore prior views.

## How to read it

Total requests, error rate, and known spend reflect the selected service and dates. Error rate is **sum of errors / sum of requests**, so high-volume days carry the correct weight. The page compares the latest seven calendar days in the selection with the seven before them. A service needs all 14 observations for a comparison.

**Estimated excess failures** = latest-week errors − (latest-week requests × previous-week error rate). This adjusts for traffic volume and ranks services by the estimated number of extra failures attributable to the rate change. It is a comparison, not a count of known incident-related failures or an SLO breach. Negative values indicate fewer failures than the prior rate would predict. The impact panel sums positive estimates from comparable services. The headline points to the largest positive estimate; if none exists, it says so. The table also shows period error rate, recent change in percentage points, and the latest reported p95. Service p95s are never averaged into a misleading overall p95.

The trend uses calendar dates. A missing service-day is displayed as a gap, never as a zero-error day. For a complete pair of weeks with valid latency values, the impact panel also compares the **median of seven reported daily p95 values** in each week. This is a change in daily p95 reports, not an aggregated p95 across requests. Data notes list the source issues and the treatment of each one.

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
