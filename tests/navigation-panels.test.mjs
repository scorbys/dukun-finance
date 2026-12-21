import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('setiap panel navigasi memiliki cabang tampilan di App', async () => {
  const [navigation, app] = await Promise.all([readFile('web/src/lib/navigation.ts','utf8'), readFile('web/src/App.tsx','utf8')]);
  const declared = new Set([...navigation.matchAll(/\bpanel:\s*['"]([^'"]+)['"]/g)].map(m => m[1]));
  const cases = new Set([...app.matchAll(/case\s+["']([^"']+)["']\s*:/g)].map(m => m[1]));
  // Market saat ini adalah cabang default di ActivePanel.
  cases.add('pasar');
  assert.deepEqual([...declared].filter(panel => !cases.has(panel)), []);
  assert.match(app, /case\s+["']dampak["']\s*:\s*return\s*<MarketImpact\s*\/>/);
  assert.match(navigation, /id:\s*['"]dampak['"][^}]*panel:\s*['"]dampak['"]/);
});
