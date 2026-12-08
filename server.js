import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dashboard } from './lib/data.js';
import { loadData } from './lib/load.js';

const data = loadData();
const assets = new Map([
  ['/', ['public/index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['public/app.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['public/styles.css', 'text/css; charset=utf-8']]
]);
const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT || 3000);

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  try {
    if (request.method !== 'GET') {
      response.writeHead(405).end('Method not allowed');
    } else if (url.pathname === '/api/dashboard') {
      const result = dashboard(data, {
        service: url.searchParams.get('service') ?? '',
        from: url.searchParams.get('from') ?? data.dates[0],
        to: url.searchParams.get('to') ?? data.dates.at(-1)
      });
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(result));
    } else if (url.pathname === '/api/usage') {
      const from = url.searchParams.get('from') ?? data.dates[0];
      const to = url.searchParams.get('to') ?? data.dates.at(-1);
      const service = url.searchParams.get('service') ?? '';
      dashboard(data, { service, from, to }); // validate filters
      const records = data.rows.filter(row => row.date >= from && row.date <= to && (!service || row.service === service));
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify({ records, quality: data.quality }));
    } else if (assets.has(url.pathname)) {
      const [path, type] = assets.get(url.pathname);
      response.writeHead(200, { 'Content-Type': type });
      response.end(await readFile(new URL(path, `file://${root}`)));
    } else {
      response.writeHead(404).end('Not found');
    }
  } catch (error) {
    const status = error instanceof RangeError ? 400 : 500;
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ error: status === 400 ? error.message : 'Server error' }));
    if (status === 500) console.error(error);
  }
});

server.listen(port, '0.0.0.0', () => console.log(`Dashboard listening on http://0.0.0.0:${port}`));
