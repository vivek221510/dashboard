import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = path => readFileSync(new URL(path, `file://${root}`), 'utf8');
const raw = JSON.parse(read('data/service-usage.json'));
const logic = read('lib/data.js').replace(/^export /gm, '');
const html = read('public/index.html');
const css = read('public/styles.css');
const app = read('public/app.js');
const output = `${logic}
const data = cleanRows(${JSON.stringify(raw)});
const assets = new Map([
  ['/', [${JSON.stringify(html)}, 'text/html; charset=utf-8']],
  ['/styles.css', [${JSON.stringify(css)}, 'text/css; charset=utf-8']],
  ['/app.js', [${JSON.stringify(app)}, 'text/javascript; charset=utf-8']]
]);
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 });
    try {
      const service = url.searchParams.get('service') ?? '';
      const from = url.searchParams.get('from') ?? data.dates[0];
      const to = url.searchParams.get('to') ?? data.dates.at(-1);
      if (url.pathname === '/api/dashboard') return json(dashboard(data, { service, from, to }));
      if (url.pathname === '/api/usage') {
        dashboard(data, { service, from, to });
        return json({ records: data.rows.filter(row => row.date >= from && row.date <= to && (!service || row.service === service)), quality: data.quality });
      }
      if (assets.has(url.pathname)) {
        const [body, type] = assets.get(url.pathname);
        return new Response(body, { headers: { 'Content-Type': type } });
      }
      return new Response('Not found', { status: 404 });
    } catch (error) {
      return error instanceof RangeError ? json({ error: error.message }, 400) : json({ error: 'Server error' }, 500);
    }
  }
};
`;
const target = new URL('../dist/server/index.js', import.meta.url);
mkdirSync(fileURLToPath(new URL('../dist/server/', import.meta.url)), { recursive: true });
writeFileSync(target, output);
console.log(`Built ${fileURLToPath(target)}`);
