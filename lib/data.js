import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const sourceFile = fileURLToPath(new URL('../data/service-usage.json', import.meta.url));

const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const nonnegative = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;

export function cleanRows(raw) {
  if (!Array.isArray(raw)) throw new Error('Dataset must be an array');

  const spellings = new Map();
  for (const row of raw) {
    if (typeof row.service !== 'string') continue;
    const key = row.service.toLowerCase();
    const counts = spellings.get(key) ?? new Map();
    counts.set(row.service, (counts.get(row.service) ?? 0) + 1);
    spellings.set(key, counts);
  }
  const canonical = new Map([...spellings].map(([key, counts]) => [key,
    [...counts].sort((a, b) => b[1] - a[1])[0][0]]));

  const quality = { sourceRows: raw.length, duplicates: 0, ambiguousServiceRows: 0,
    invalidRows: 0, missingLatency: 0, invalidCost: 0, missingServiceDays: 0 };
  const seen = new Set();
  const rows = [];
  for (const row of raw) {
    if (!validDay(row.date) || typeof row.service !== 'string' || !row.service.trim()
      || typeof row.region !== 'string' || !Number.isInteger(row.requests) || !nonnegative(row.requests)
      || !Number.isInteger(row.errors) || !nonnegative(row.errors) || row.errors > row.requests) {
      quality.invalidRows++;
      continue;
    }
    // A lone case variant may be a mislabeled row. Quarantine it instead of guessing.
    if (canonical.get(row.service.toLowerCase()) !== row.service) {
      quality.ambiguousServiceRows++;
      continue;
    }
    const fingerprint = JSON.stringify(row);
    if (seen.has(fingerprint)) {
      quality.duplicates++;
      continue;
    }
    seen.add(fingerprint);
    const p95_ms = nonnegative(row.p95_ms) ? row.p95_ms : null;
    const cost_usd = nonnegative(row.cost_usd) ? row.cost_usd : null;
    if (p95_ms === null) quality.missingLatency++;
    if (cost_usd === null) quality.invalidCost++;
    rows.push({ date: row.date, service: row.service, region: row.region,
      requests: row.requests, errors: row.errors, p95_ms, cost_usd });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service));
  const dates = [...new Set(rows.map(row => row.date))];
  const services = [...new Set(rows.map(row => row.service))].sort();
  const present = new Set(rows.map(row => `${row.date}|${row.service}`));
  quality.missingServiceDays = dates.reduce((count, date) => count + services.filter(
    service => !present.has(`${date}|${service}`)).length, 0);
  quality.usableRows = rows.length;
  return { rows, dates, services, quality };
}

export function loadData() {
  return cleanRows(JSON.parse(readFileSync(sourceFile, 'utf8')));
}

const metrics = rows => {
  const requests = rows.reduce((sum, row) => sum + row.requests, 0);
  const errors = rows.reduce((sum, row) => sum + row.errors, 0);
  const cost = rows.reduce((sum, row) => sum + (row.cost_usd ?? 0), 0);
  return { requests, errors, errorRate: requests ? 100 * errors / requests : null,
    cost, costDays: rows.filter(row => row.cost_usd !== null).length, days: rows.length };
};

export function dashboard(data, { service = '', from = data.dates[0], to = data.dates.at(-1) } = {}) {
  if (service && !data.services.includes(service)) throw new RangeError('Unknown service');
  if (!validDay(from) || !validDay(to) || from > to) throw new RangeError('Invalid date range');
  const dates = data.dates.filter(date => date >= from && date <= to);
  const rows = data.rows.filter(row => row.date >= from && row.date <= to && (!service || row.service === service));
  const recent = dates.slice(-7);
  const previous = dates.slice(-14, -7);
  const serviceStats = (service ? [service] : data.services).map(name => {
    const matching = rows.filter(row => row.service === name);
    const latest = matching.at(-1);
    const lastRows = matching.filter(row => recent.includes(row.date));
    const priorRows = matching.filter(row => previous.includes(row.date));
    const last = metrics(lastRows);
    const prior = metrics(priorRows);
    const full = metrics(matching);
    const comparable = recent.length === 7 && previous.length === 7 && lastRows.length === 7 && priorRows.length === 7;
    return { service: name, region: latest?.region ?? null, ...full,
      latestP95: latest?.p95_ms ?? null, latestDate: latest?.date ?? null,
      recentRate: last.errorRate,
      priorRate: comparable ? prior.errorRate : null,
      changePp: comparable ? last.errorRate - prior.errorRate : null };
  }).sort((a, b) => (b.changePp ?? -Infinity) - (a.changePp ?? -Infinity) ||
    (b.errorRate ?? -Infinity) - (a.errorRate ?? -Infinity));
  const daily = dates.map(date => ({ date, ...metrics(rows.filter(row => row.date === date)) }));
  const worsening = serviceStats.find(item => item.changePp !== null && item.changePp >= 0.2) ?? null;
  return { from, to, selectedService: service, availableServices: data.services,
    availableDates: { from: data.dates[0], to: data.dates.at(-1) },
    summary: metrics(rows), daily, services: serviceStats, worsening, quality: data.quality };
}
