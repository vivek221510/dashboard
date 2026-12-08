const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const nonnegative = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const calendarDays = (from, to) => {
  const days = [];
  for (let time = Date.parse(`${from}T00:00:00Z`); time <= Date.parse(`${to}T00:00:00Z`); time += 86400000) {
    days.push(new Date(time).toISOString().slice(0, 10));
  }
  return days;
};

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
    invalidRows: 0, missingLatency: 0, invalidCost: 0, missingServiceDays: 0, issues: [] };
  const seen = new Set();
  const rows = [];
  for (const row of raw) {
    if (!validDay(row.date) || typeof row.service !== 'string' || !row.service.trim()
      || typeof row.region !== 'string' || !Number.isInteger(row.requests) || !nonnegative(row.requests)
      || !Number.isInteger(row.errors) || !nonnegative(row.errors) || row.errors > row.requests) {
      quality.invalidRows++;
      quality.issues.push({ type: 'invalid_row', date: row.date ?? null, service: row.service ?? null });
      continue;
    }
    // A lone case variant may be a mislabeled row. Quarantine it instead of guessing.
    if (canonical.get(row.service.toLowerCase()) !== row.service) {
      quality.ambiguousServiceRows++;
      quality.issues.push({ type: 'ambiguous_service', date: row.date, service: row.service });
      continue;
    }
    const fingerprint = JSON.stringify([row.date, row.service, row.region,
      row.requests, row.errors, row.p95_ms, row.cost_usd]);
    if (seen.has(fingerprint)) {
      quality.duplicates++;
      quality.issues.push({ type: 'duplicate', date: row.date, service: row.service });
      continue;
    }
    seen.add(fingerprint);
    const p95_ms = nonnegative(row.p95_ms) ? row.p95_ms : null;
    const cost_usd = nonnegative(row.cost_usd) ? row.cost_usd : null;
    if (p95_ms === null) {
      quality.missingLatency++;
      quality.issues.push({ type: 'missing_latency', date: row.date, service: row.service });
    }
    if (cost_usd === null) {
      quality.invalidCost++;
      quality.issues.push({ type: 'invalid_cost', date: row.date, service: row.service });
    }
    rows.push({ date: row.date, service: row.service, region: row.region,
      requests: row.requests, errors: row.errors, p95_ms, cost_usd });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service));
  const dates = [...new Set(rows.map(row => row.date))];
  const services = [...new Set(rows.map(row => row.service))].sort();
  const present = new Set(rows.map(row => `${row.date}|${row.service}`));
  for (const date of calendarDays(dates[0], dates.at(-1))) {
    for (const service of services) {
      if (!present.has(`${date}|${service}`)) {
        quality.missingServiceDays++;
        quality.issues.push({ type: 'missing_service_day', date, service });
      }
    }
  }
  quality.usableRows = rows.length;
  return { rows, dates, services, quality };
}

const metrics = rows => {
  const requests = rows.reduce((sum, row) => sum + row.requests, 0);
  const errors = rows.reduce((sum, row) => sum + row.errors, 0);
  const cost = rows.reduce((sum, row) => sum + (row.cost_usd ?? 0), 0);
  return { requests, errors, errorRate: requests ? 100 * errors / requests : null,
    cost, costDays: rows.filter(row => row.cost_usd !== null).length, days: rows.length };
};
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
};

export function dashboard(data, { service = '', from = data.dates[0], to = data.dates.at(-1) } = {}) {
  if (service && !data.services.includes(service)) throw new RangeError('Unknown service');
  if (!validDay(from) || !validDay(to) || from > to || from < data.dates[0] || to > data.dates.at(-1)) {
    throw new RangeError('Invalid date range');
  }
  const dates = calendarDays(from, to);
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
    const comparable = recent.length === 7 && previous.length === 7
      && new Set(lastRows.map(row => row.date)).size === 7
      && new Set(priorRows.map(row => row.date)).size === 7;
    const latencyComparable = comparable && lastRows.length === 7 && priorRows.length === 7
      && lastRows.every(row => row.p95_ms !== null) && priorRows.every(row => row.p95_ms !== null);
    return { service: name, region: latest?.region ?? null, ...full,
      latestP95: latest?.p95_ms ?? null, latestDate: latest?.date ?? null,
      recentMedianP95: latencyComparable ? median(lastRows.map(row => row.p95_ms)) : null,
      priorMedianP95: latencyComparable ? median(priorRows.map(row => row.p95_ms)) : null,
      recentRate: last.errorRate,
      priorRate: comparable ? prior.errorRate : null,
      recentRequests: last.requests, recentErrors: last.errors,
      changePp: comparable ? last.errorRate - prior.errorRate : null,
      excessFailures: comparable ? last.errors - last.requests * prior.errors / prior.requests : null };
  }).sort((a, b) => (b.excessFailures ?? -Infinity) - (a.excessFailures ?? -Infinity) ||
    (b.errorRate ?? -Infinity) - (a.errorRate ?? -Infinity));
  const daily = dates.map(date => {
    const dayRows = rows.filter(row => row.date === date);
    return { date, ...metrics(dayRows), p95Ms: service && dayRows.length === 1 ? dayRows[0].p95_ms : null };
  });
  const worsening = serviceStats.find(item => item.excessFailures !== null && item.excessFailures > 0) ?? null;
  const positiveExcess = serviceStats.reduce((sum, item) => sum + Math.max(0, item.excessFailures ?? 0), 0);
  return { from, to, selectedService: service, availableServices: data.services,
    availableDates: { from: data.dates[0], to: data.dates.at(-1) },
    summary: metrics(rows), daily, services: serviceStats, worsening, positiveExcess, quality: data.quality };
}
