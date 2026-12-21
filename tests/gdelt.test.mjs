import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGdelt } from '../lib/gdelt.js';
test('GDELT hanya memasukkan tautan web dan tanggal yang valid', () => {
  const items = normalizeGdelt([{ title: 'Indonesia economy', url: 'https://example.com/news', seendate: '20261210T120000Z' }, { title: 'unsafe', url: 'javascript:alert(1)', seendate: '20261210T120000Z' }]);
  assert.equal(items.length, 1);
  assert.equal(items[0].publishedAt, Date.parse('2026-12-10T12:00:00Z'));
  assert.match(items[0].source, /GDELT/);
});
