import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cleanRows } from './data.js';

export const sourceFile = fileURLToPath(new URL('../data/service-usage.json', import.meta.url));

export function loadData() {
  return cleanRows(JSON.parse(readFileSync(sourceFile, 'utf8')));
}
