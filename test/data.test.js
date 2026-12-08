import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanRows, dashboard } from '../lib/data.js';
import { loadData } from '../lib/load.js';

const row = (date, service, requests, errors, extra = {}) => ({
  date, service, region: 'test-1', requests, errors, p95_ms: 100, cost_usd: 10, ...extra
});

test('quarantines ambiguous labels, deduplicates, and preserves missing measurements', () => {
  const base = row('2026-10-01', 'payments-api', 100, 2, { p95_ms: null, cost_usd: -3 });
  const data = cleanRows([base, { cost_usd: -3, p95_ms: null, errors: 2, requests: 100,
    region: 'test-1', service: 'payments-api', date: '2026-10-01' }, row('2026-10-02', 'payments-api', 100, 1),
    row('2026-10-02', 'Payments-API', 9000, 1)]);
  assert.equal(data.rows.length, 2);
  assert.equal(data.rows[0].cost_usd, null);
  assert.equal(data.rows[0].p95_ms, null);
  assert.deepEqual([data.quality.duplicates, data.quality.ambiguousServiceRows,
    data.quality.missingLatency, data.quality.invalidCost], [1, 1, 1, 1]);
});

test('uses request-weighted error rate and a complete 7-day comparison', () => {
  const raw = [];
  for (let i = 1; i <= 14; i++) {
    const date = `2026-10-${String(i).padStart(2, '0')}`;
    raw.push(row(date, 'search', i === 14 ? 900 : 100, i <= 7 ? 1 : i === 14 ? 90 : 5));
  }
  const result = dashboard(cleanRows(raw));
  assert.equal(result.services[0].priorRate, 1);
  assert.equal(result.services[0].recentRate, 120 / 1500 * 100);
  assert.equal(result.services[0].changePp, 7);
  assert.equal(result.services[0].excessFailures, 105);
  assert.equal(result.positiveExcess, 105);
  assert.equal(result.services[0].recentMedianP95, 100);
  assert.equal(result.services[0].priorMedianP95, 100);
  assert.equal(result.summary.errorRate, 127 / 2200 * 100);
  assert.equal(result.worsening.service, 'search');
  assert.equal(dashboard(cleanRows(raw), { from: '2026-10-02' }).services[0].changePp, null);
});

test('real dataset keeps eight services and exposes its data quality counts', () => {
  const data = loadData();
  assert.equal(data.services.length, 8);
  assert.equal(data.quality.usableRows, 239);
  assert.equal(data.quality.missingServiceDays, 1);
  assert.equal(data.quality.issues.length, 6);
  const gateway = dashboard(data, { service: 'web-gateway' });
  assert.equal(gateway.daily.find(day => day.date === '2026-10-19').errorRate, null);
  assert.equal(gateway.daily.find(day => day.date === '2026-10-19').p95Ms, null);
  assert.equal(gateway.services[0].changePp, null);
  assert.equal(gateway.services[0].excessFailures, null);
  assert.equal(dashboard(data, { service: 'search' }).services.length, 1);
  assert.equal(dashboard(data, { service: 'search' }).services[0].recentMedianP95, 1102);
  assert.equal(dashboard(data, { service: 'search' }).services[0].priorMedianP95, 264);
  assert.equal(dashboard(data, { service: 'search' }).daily.find(day => day.date === '2026-10-09').costDays, 0);
  assert.throws(() => dashboard(data, { service: 'missing' }), RangeError);
  assert.throws(() => dashboard(data, { from: '2026-10-31', to: '2026-10-01' }), RangeError);
  assert.throws(() => dashboard(data, { from: '2026-09-30' }), RangeError);
});

test('calendar gaps stay visible even if an entire date is absent from the source', () => {
  const data = cleanRows([row('2026-10-01', 'search', 100, 1), row('2026-10-03', 'search', 100, 2)]);
  assert.equal(data.quality.missingServiceDays, 1);
  assert.equal(dashboard(data).daily.length, 3);
  assert.equal(dashboard(data).daily[1].errorRate, null);
});
