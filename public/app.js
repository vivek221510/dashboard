const $ = id => document.getElementById(id);
const integer = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const day = value => new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
const shortDay = value => new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
const safe = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const rate = value => value === null ? '—' : `${value.toFixed(2)}%`;
const change = value => value === null ? '—' : Math.abs(value) < 0.005 ? '0.00 pp' : `${value > 0 ? '+' : ''}${value.toFixed(2)} pp`;
let bounds;
let pending;

function renderChart(points) {
  const chart = $('chart');
  if (!points.length || points.every(point => point.errorRate === null)) {
    chart.innerHTML = '<div class="empty">No records in this period</div>';
    $('chart-range').textContent = '';
    return;
  }
  const values = points.map(point => point.errorRate ?? 0);
  const ceiling = Math.max(0.5, Math.ceil(Math.max(...values) * 1.2 * 2) / 2);
  const width = 720, height = 230, left = 42, right = 14, top = 16, bottom = 28;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  const coords = values.map((value, index) => ({ x: left + (points.length === 1 ? plotWidth / 2 : index * plotWidth / (points.length - 1)), y: top + plotHeight * (1 - value / ceiling) }));
  const line = coords.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
  const area = `${line} L${coords.at(-1).x.toFixed(1)},${top + plotHeight} L${coords[0].x.toFixed(1)},${top + plotHeight} Z`;
  const grid = [0, .25, .5, .75, 1].map(fraction => {
    const y = top + plotHeight * (1 - fraction);
    return `<line x1="${left}" y1="${y}" x2="${width - right}" y2="${y}" class="grid-line"/><text x="${left - 10}" y="${y + 4}" text-anchor="end" class="axis-text">${(ceiling * fraction).toFixed(1)}%</text>`;
  }).join('');
  const last = coords.at(-1);
  chart.innerHTML = `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#c25735" stop-opacity=".18"/><stop offset="100%" stop-color="#c25735" stop-opacity="0"/></linearGradient></defs>${grid}<path d="${area}" fill="url(#chart-fill)"/><path d="${line}" fill="none" stroke="#c25735" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${last.x}" cy="${last.y}" r="5" fill="#c25735" stroke="#fff" stroke-width="3"/></svg>`;
  chart.setAttribute('aria-label', `Daily error rate from ${day(points[0].date)} to ${day(points.at(-1).date)}. Latest ${rate(points.at(-1).errorRate)}.`);
  $('chart-range').innerHTML = `<span>${shortDay(points[0].date)}</span><span>Latest: <strong>${rate(points.at(-1).errorRate)}</strong></span><span>${shortDay(points.at(-1).date)}</span>`;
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
  const insight = $('insight');
  insight.classList.toggle('quiet', !signal);
  insight.querySelector('.insight-pulse').textContent = signal ? '!' : 'OK';
  insight.querySelector('.insight-kicker').textContent = signal ? 'SIGNAL TO REVIEW' : 'NO CLEAR WORSENING SIGNAL';
  insight.querySelector('h2').textContent = signal ? `${signal.service} error rate is rising` : 'No service crossed the alert threshold';
  insight.querySelector('p').textContent = signal
    ? `${rate(signal.priorRate)} → ${rate(signal.recentRate)} over the two latest 7-day windows (${change(signal.changePp)}). Inspect this service first.`
    : data.daily.length < 14 ? 'Choose at least 14 days for a complete week-over-week comparison.' : 'No complete comparison window increased by 0.20 percentage points or more.';

  renderChart(data.daily);
  const rising = data.services.filter(service => service.changePp !== null && service.changePp >= 0.005).length;
  $('focus').innerHTML = `<div class="focus-number">${rising.toString().padStart(2, '0')}<span> / ${data.services.length.toString().padStart(2, '0')}</span></div><p>services with a higher error rate in the latest 7-day window</p><div class="focus-rule"></div><div class="focus-detail"><span>HIGHEST INCREASE</span><strong>${signal ? safe(signal.service) : 'No clear signal'}</strong><em>${signal ? change(signal.changePp) : '—'}</em></div>`;

  $('service-count').textContent = `${data.services.length} ${data.services.length === 1 ? 'SERVICE' : 'SERVICES'}`;
  $('service-rows').innerHTML = data.services.map(item => `<tr><td><button class="service-link" type="button" data-service="${safe(item.service)}">${safe(item.service)}</button><span class="region">${safe(item.region ?? '—')}</span></td><td>${integer.format(item.requests)}</td><td><span class="rate-value">${rate(item.errorRate)}</span></td><td><span class="delta ${item.changePp === null || Math.abs(item.changePp) < 0.005 ? 'neutral' : item.changePp > 0 ? 'up' : 'down'}">${change(item.changePp)}</span></td><td>${item.latestP95 === null ? '<span class="muted">—</span>' : `${integer.format(item.latestP95)} ms`}</td><td>${money.format(item.cost)}${item.costDays < item.days ? '<span class="incomplete" title="Some cost entries are missing or invalid">*</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No records in this period</td></tr>';
  document.querySelectorAll('[data-service]').forEach(button => button.addEventListener('click', () => {
    $('service').value = button.dataset.service;
    load();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }));
  const q = data.quality;
  $('quality-note').textContent = `${q.usableRows} of ${q.sourceRows} source rows used. Removed ${q.duplicates} exact duplicate and quarantined ${q.ambiguousServiceRows} ambiguous service label; ${q.missingServiceDays} service-day remains missing. ${q.missingLatency} missing p95 values stay blank. ${q.invalidCost} negative cost is excluded from spend. Asterisk marks incomplete service spend.`;
}

async function load() {
  pending?.abort();
  pending = new AbortController();
  const params = new URLSearchParams();
  if ($('service').value) params.set('service', $('service').value);
  if ($('from').value) params.set('from', $('from').value);
  if ($('to').value) params.set('to', $('to').value);
  try {
    const response = await fetch(`/api/dashboard?${params}`, { signal: pending.signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to load dashboard');
    $('error').hidden = true;
    render(data);
  } catch (error) {
    if (error.name === 'AbortError') return;
    $('error').textContent = error.message;
    $('error').hidden = false;
  }
}

['service', 'from', 'to'].forEach(id => $(id).addEventListener('change', load));
$('reset').addEventListener('click', () => {
  $('service').value = '';
  $('from').value = bounds.from;
  $('to').value = bounds.to;
  load();
});
load();
