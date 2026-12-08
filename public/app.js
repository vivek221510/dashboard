const $ = id => document.getElementById(id);
const integer = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const impactCompact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const day = value => new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
const shortDay = value => new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
const safe = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const rate = value => value === null ? '—' : `${value.toFixed(2)}%`;
const change = value => value === null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(Math.abs(value) < 0.005 ? 3 : 2)} pp`;
const impact = value => value === null ? '—' : `${value > 0 ? '+' : value < 0 ? '−' : ''}${integer.format(Math.abs(Math.round(value)))}`;
let bounds;
let pending;

function renderChart(points) {
  const chart = $('chart');
  if (!points.length || points.every(point => point.errorRate === null)) {
    chart.innerHTML = '<div class="empty">No records in this period</div>';
    $('chart-range').textContent = '';
    return;
  }
  const values = points.map(point => point.errorRate);
  const ceiling = Math.max(0.5, Math.ceil(Math.max(...values.filter(value => value !== null)) * 1.2 * 2) / 2);
  const width = 720, height = 230, left = 42, right = 14, top = 16, bottom = 28;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  const coords = values.map((value, index) => value === null ? null : ({
    x: left + (points.length === 1 ? plotWidth / 2 : index * plotWidth / (points.length - 1)),
    y: top + plotHeight * (1 - value / ceiling)
  }));
  const segments = [];
  let segment = [];
  for (const point of coords) {
    if (point) segment.push(point);
    else if (segment.length) { segments.push(segment); segment = []; }
  }
  if (segment.length) segments.push(segment);
  const line = segment => segment.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
  const paths = segments.map(segment => {
    const path = line(segment);
    const area = segment.length > 1 ? `<path d="${path} L${segment.at(-1).x.toFixed(1)},${top + plotHeight} L${segment[0].x.toFixed(1)},${top + plotHeight} Z" fill="url(#chart-fill)"/>` : '';
    return `${area}<path d="${path}" fill="none" stroke="#c25735" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  }).join('');
  const markers = coords.map((point, index) => point ? `<circle cx="${point.x}" cy="${point.y}" r="8" fill="transparent"><title>${shortDay(points[index].date)}: ${rate(points[index].errorRate)} · ${integer.format(points[index].errors)} errors / ${integer.format(points[index].requests)} requests</title></circle>` : '').join('');
  const grid = [0, .25, .5, .75, 1].map(fraction => {
    const y = top + plotHeight * (1 - fraction);
    return `<line x1="${left}" y1="${y}" x2="${width - right}" y2="${y}" class="grid-line"/><text x="${left - 10}" y="${y + 4}" text-anchor="end" class="axis-text">${(ceiling * fraction).toFixed(1)}%</text>`;
  }).join('');
  const lastIndex = coords.findLastIndex(point => point !== null);
  const last = coords[lastIndex];
  const missing = points.length - values.filter(value => value !== null).length;
  chart.innerHTML = `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#c25735" stop-opacity=".18"/><stop offset="100%" stop-color="#c25735" stop-opacity="0"/></linearGradient></defs>${grid}${paths}<circle cx="${last.x}" cy="${last.y}" r="5" fill="#c25735" stroke="#fff" stroke-width="3"/>${markers}</svg>`;
  chart.setAttribute('aria-label', `Daily error rate from ${day(points[0].date)} to ${day(points.at(-1).date)}. Last observed ${rate(points[lastIndex].errorRate)} on ${day(points[lastIndex].date)}.${missing ? ` ${missing} missing ${missing === 1 ? 'day is' : 'days are'} shown as ${missing === 1 ? 'a gap' : 'gaps'}.` : ''}`);
  $('chart-range').innerHTML = `<span>${shortDay(points[0].date)}</span><span>Last observed: <strong>${rate(points[lastIndex].errorRate)}</strong>${missing ? ` · ${missing} day gap${missing === 1 ? '' : 's'}` : ''}</span><span>${shortDay(points.at(-1).date)}</span>`;
}

function render(data) {
  bounds = data.availableDates;
  $('data-through').textContent = day(bounds.to);
  if (!$('service').dataset.ready) {
    $('service').innerHTML = '<option value="">All services</option>' + data.availableServices.map(name => `<option value="${safe(name)}">${safe(name)}</option>`).join('');
    $('service').dataset.ready = 'true';
    $('from').min = $('to').min = bounds.from;
    $('from').max = $('to').max = bounds.to;
  }
  $('service').value = data.selectedService;
  $('from').value = data.from;
  $('to').value = data.to;
  $('requests').textContent = compact.format(data.summary.requests);
  $('requests-caption').textContent = `${integer.format(data.summary.requests)} across ${data.daily.length} days`;
  $('rate').textContent = rate(data.summary.errorRate);
  $('errors-caption').textContent = `${integer.format(data.summary.errors)} failed requests`;
  $('cost').textContent = money.format(data.summary.cost);
  $('cost-caption').textContent = data.summary.costDays === data.summary.days
    ? `${data.summary.costDays} of ${data.summary.days} entries included`
    : `${data.summary.days - data.summary.costDays} cost ${data.summary.days - data.summary.costDays === 1 ? 'entry' : 'entries'} missing / invalid`;

  const signal = data.worsening;
  const comparable = data.services.filter(service => service.excessFailures !== null).length;
  const insight = $('insight');
  insight.classList.toggle('quiet', !signal);
  insight.querySelector('.insight-pulse').textContent = signal ? '!' : 'OK';
  insight.querySelector('.insight-kicker').textContent = signal ? data.selectedService ? 'SELECTED SERVICE TREND' : 'FIRST SERVICE TO REVIEW' : comparable ? 'NO MEASURED INCREASE' : 'COMPARISON UNAVAILABLE';
  insight.querySelector('h2').textContent = signal ? data.selectedService ? `${signal.service} error rate rose` : `Review ${signal.service} first` : comparable ? 'No comparable service worsened' : 'Not enough complete data to compare';
  insight.querySelector('p').textContent = signal
    ? `About ${integer.format(Math.round(signal.excessFailures))} excess failures at the prior week's rate. Error rate rose from ${rate(signal.priorRate)} to ${rate(signal.recentRate)} (${change(signal.changePp)}).`
    : data.daily.length < 14 ? 'Choose at least 14 days for a complete week-over-week comparison.' : comparable ? 'No service with a complete 14-day comparison had a higher error rate.' : 'A service needs all 14 observations for a reliable comparison.';
  $('inspect').hidden = !signal || data.selectedService === signal.service;
  $('inspect').onclick = signal ? () => { $('service').value = signal.service; navigate(); } : null;

  renderChart(data.daily);
  const rising = data.services.filter(service => service.excessFailures !== null && service.excessFailures > 0).length;
  const latencyService = signal ?? (data.selectedService ? data.services[0] : null);
  const hasLatency = latencyService?.priorMedianP95 > 0
    && latencyService?.recentMedianP95 !== null && latencyService?.recentMedianP95 !== undefined;
  $('focus').innerHTML = `<div class="focus-number">${comparable ? `≈${impactCompact.format(Math.round(data.positiveExcess))}` : '—'}</div><p>estimated extra failed requests across ${comparable} comparable ${comparable === 1 ? 'service' : 'services'}</p><div class="focus-rule"></div><div class="focus-detail"><span>${hasLatency ? `${safe(latencyService.service)} · MEDIAN DAILY P95` : 'COMPLETE COMPARISONS'}</span><strong>${hasLatency ? `${integer.format(latencyService.priorMedianP95)} → ${integer.format(latencyService.recentMedianP95)} ms` : `${rising} rising / ${comparable} comparable`}</strong><em>${hasLatency ? `${(latencyService.recentMedianP95 / latencyService.priorMedianP95).toFixed(1)}×` : `${data.services.length - comparable} unavailable`}</em></div>`;

  $('service-panel').hidden = Boolean(data.selectedService);
  $('drilldown').hidden = !data.selectedService;
  $('service-count').textContent = `${data.services.length} ${data.services.length === 1 ? 'SERVICE' : 'SERVICES'}`;
  $('service-rows').innerHTML = data.services.map(item => `<tr><td><button class="service-link" type="button" data-service="${safe(item.service)}">${safe(item.service)}</button><span class="region">${safe(item.region ?? '—')}</span></td><td>${integer.format(item.requests)}</td><td><span class="rate-value">${rate(item.errorRate)}</span></td><td><span class="delta ${item.changePp === null || Math.abs(item.changePp) < 0.005 ? 'neutral' : item.changePp > 0 ? 'up' : 'down'}">${change(item.changePp)}</span></td><td><span class="delta ${item.excessFailures === null || Math.abs(item.excessFailures) < 0.5 ? 'neutral' : item.excessFailures > 0 ? 'up' : 'down'}">${impact(item.excessFailures)}</span></td><td>${item.latestP95 === null ? '<span class="muted">—</span>' : `${integer.format(item.latestP95)} ms`}</td><td>${money.format(item.cost)}${item.costDays < item.days ? '<span class="incomplete" title="Some cost entries are missing or invalid">*</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No records in this period</td></tr>';
  document.querySelectorAll('[data-service]').forEach(button => button.addEventListener('click', () => {
    $('service').value = button.dataset.service;
    navigate();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }));
  if (data.selectedService) {
    $('drill-title').textContent = `${data.selectedService} daily records`;
    $('drill-subtitle').textContent = `${data.services[0].region ?? 'Region unknown'} · ${day(data.from)} to ${day(data.to)} · latest day first`;
    $('daily-rows').innerHTML = [...data.daily].reverse().map(item => item.days === 0
      ? `<tr class="missing-row"><td>${shortDay(item.date)}</td><td colspan="5">No observation in source</td></tr>`
      : `<tr><td>${shortDay(item.date)}</td><td>${integer.format(item.requests)}</td><td>${integer.format(item.errors)}</td><td><span class="rate-value">${rate(item.errorRate)}</span></td><td>${item.p95Ms === null ? '<span class="muted">—</span>' : `${integer.format(item.p95Ms)} ms`}</td><td>${item.costDays === 0 ? '<span class="muted">—</span>' : money.format(item.cost)}</td></tr>`).join('');
  }
  const q = data.quality;
  $('quality-note').textContent = `${q.usableRows} of ${q.sourceRows} source rows used. ${q.duplicates} duplicate removed; ${q.ambiguousServiceRows} ambiguous row quarantined; ${q.missingServiceDays} service-day missing. Missing p95 values stay unknown, and invalid costs are excluded from known spend. Asterisk marks incomplete service spend.`;
  $('quality-toggle').textContent = `Inspect ${q.issues.length} data issues`;
  const issueLabels = { invalid_row: 'Invalid core fields; row excluded', ambiguous_service: 'Ambiguous service label; row quarantined',
    duplicate: 'Exact duplicate; second copy removed', missing_latency: 'Missing p95; left unknown',
    invalid_cost: 'Invalid cost; excluded from known spend', missing_service_day: 'Missing service-day; no value imputed' };
  $('quality-issues').innerHTML = q.issues.map(issue => `<li><span>${safe(issue.date ?? 'Unknown date')}</span><strong>${safe(issue.service ?? 'Unknown service')}</strong><span>${issueLabels[issue.type] ?? 'Data issue'}</span></li>`).join('');
}

async function load() {
  pending?.abort();
  pending = new AbortController();
  const current = new URLSearchParams(window.location.search);
  const params = new URLSearchParams();
  for (const key of ['service', 'from', 'to']) if (current.get(key)) params.set(key, current.get(key));
  try {
    const response = await fetch(`/api/dashboard?${params}`, { signal: pending.signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to load dashboard');
    $('error').hidden = true;
    render(data);
  } catch (error) {
    if (error.name === 'AbortError') return;
    if (!bounds && window.location.search && ['Invalid date range', 'Unknown service'].includes(error.message)) {
      history.replaceState(null, '', window.location.pathname);
      load();
      return;
    }
    $('error').textContent = error.message;
    $('error').hidden = false;
  }
}

function navigate() {
  if (!bounds) return;
  const params = new URLSearchParams();
  if ($('service').value) params.set('service', $('service').value);
  if ($('from').value && $('from').value !== bounds.from) params.set('from', $('from').value);
  if ($('to').value && $('to').value !== bounds.to) params.set('to', $('to').value);
  const target = `${location.pathname}${params.size ? `?${params}` : ''}`;
  if (target !== `${location.pathname}${location.search}`) history.pushState(null, '', target);
  load();
}

['service', 'from', 'to'].forEach(id => $(id).addEventListener('change', navigate));
$('latest14').addEventListener('click', () => {
  if (!bounds) return;
  const start = new Date(`${bounds.to}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 13);
  $('from').value = start.toISOString().slice(0, 10) < bounds.from ? bounds.from : start.toISOString().slice(0, 10);
  $('to').value = bounds.to;
  navigate();
});
$('full-period').addEventListener('click', () => {
  if (!bounds) return;
  $('from').value = bounds.from;
  $('to').value = bounds.to;
  navigate();
});
$('reset').addEventListener('click', () => {
  if (!bounds) return;
  $('service').value = '';
  $('from').value = bounds.from;
  $('to').value = bounds.to;
  navigate();
});
$('back-all').addEventListener('click', () => { $('service').value = ''; navigate(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
$('copy-link').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    $('copy-link').textContent = 'Link copied';
  } catch {
    $('copy-link').textContent = 'Copy unavailable';
  }
  setTimeout(() => { $('copy-link').textContent = 'Copy view link'; }, 2000);
});
window.addEventListener('popstate', load);
load();
