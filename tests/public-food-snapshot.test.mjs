import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPublicFoodSnapshot, loadNationalFood, sanitizePublicFood } from '../lib/public-food-snapshot.js';

const citizen = '@contohwarga https://threads.net/post/123 kutipan warga rahasia';
const foodUrl = 'https://api-panelhargav2.badanpangan.go.id/api/front/harga-pangan-informasi?province_id=&city_id=&level_harga_id=3';
function response(body, url = foodUrl) {
  const result = new Response(body);
  Object.defineProperty(result, 'url', { value: url });
  return result;
}
const sample = () => ({ id: 1, name: 'Beras Premium', unit: 'Rp/Kg', today: 15000, yesterday: 10000, yesterdayDate: '20-12-2026', reportedToday: true, latestPrice: 15000, latestDate: '2026-12-21', previousDate: '2026-12-20', latestChangePct: 50, trend7d: { date: '2026-12-14', changePct: 5, quote: citizen }, icon: citizen, quote: citizen });

test('cron builds a national snapshot from an explicit injected loader', async () => {
  let scope;
  const result = await buildPublicFoodSnapshot({ load: async value => { scope = value; return [sample(), { ...sample(), name: citizen }]; }, now: () => 1797811200000 });
  assert.deepEqual(scope, { provinceId: '', cityId: '', level: 3 });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].unit, 'Rp/kg');
  assert.equal(result.items[0].yesterdayDate, '2026-12-20');
  assert.equal(result.items[0].changePct, 50);
  assert.equal(result.impact.averageChangePct, 50);
  assert.doesNotMatch(JSON.stringify(result), /@contohwarga|threads\.net|kutipan warga/);
  assert.deepEqual(sanitizePublicFood(result), result);
});

test('Bapanas loader uses fixed national endpoint, signal, and only maps data', async () => {
  const controller = new AbortController();
  const rows = await loadNationalFood({ signal: controller.signal, now: () => Date.parse('2026-12-21T00:00:00Z'), fetchImpl: async (url, options) => {
    assert.equal(url, foodUrl);
    assert.equal(options.signal.aborted, false);
    assert.equal(options.redirect, 'error');
    return response(JSON.stringify({ status: 'success', data: [{ id: 1, name: 'Beras Premium', satuan: 'Rp./Kg', today: '15000', yesterday: '10000', yesterday_date: '20-12-2026', quote: citizen }] }));
  } });
  const result = sanitizePublicFood({ items: rows, generatedAt: 1 });
  assert.equal(result.items[0].latestDate, '2026-12-21');
  assert.equal(result.items[0].today, 15000);
  assert.doesNotMatch(JSON.stringify(result), /@contohwarga|threads\.net|kutipan warga/);
});

test('Bapanas loader rejects oversized, invalid and cancelled responses', async () => {
  await assert.rejects(loadNationalFood({ fetchImpl: async () => response('x'.repeat(1024 * 1024 + 1)) }), /terlalu besar/);
  await assert.rejects(loadNationalFood({ fetchImpl: async () => response(JSON.stringify({ status: 'success', data: {} })) }), /tidak valid/);
  await assert.rejects(loadNationalFood({ fetchImpl: async () => response('{}', 'https://example.invalid/') }), /URL/);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(loadNationalFood({ signal: controller.signal, fetchImpl: async (_, { signal }) => { signal.throwIfAborted(); } }), { name: 'AbortError' });
});

test('abort stops hanging fetch and hanging response body', async () => {
  const first = new AbortController();
  const pendingFetch = loadNationalFood({ signal: first.signal, fetchImpl: () => new Promise(() => {}) });
  first.abort();
  await assert.rejects(pendingFetch, { name: 'AbortError' });
  const second = new AbortController();
  let reading;
  const started = new Promise(resolve => { reading = resolve; });
  const pendingRead = loadNationalFood({ signal: second.signal, fetchImpl: async () => ({ ok: true, redirected: false, url: foodUrl, headers: new Headers(), body: { getReader: () => ({ read: () => { reading(); return new Promise(() => {}); }, cancel: () => new Promise(() => {}), releaseLock() {} }) } }) });
  await started;
  second.abort();
  await assert.rejects(pendingRead, { name: 'AbortError' });
});

test('Bapanas deadline aborts a hung source and cannot exceed eight seconds', async () => {
  const keepAlive = setTimeout(() => {}, 1000);
  try {
    await assert.rejects(loadNationalFood({ timeoutMs: 15, fetchImpl: () => new Promise(() => {}) }), { name: 'TimeoutError' });
    await assert.rejects(loadNationalFood({ timeoutMs: 8001 }), /Batas waktu/);
  } finally { clearTimeout(keepAlive); }
});

test('invalid prices and dates cannot produce misleading changes', () => {
  const result = sanitizePublicFood({ items: [{ ...sample(), today: 10000, yesterday: 1, yesterdayDate: '2026-02-30', trend7d: { date: '2026-02-30', changePct: 5 } }], generatedAt: 1 });
  assert.equal(result.items[0].changePct, null);
  assert.equal(result.items[0].yesterdayDate, null);
  assert.equal(result.items[0].trend7d, null);
  assert.equal(result.impact.averageChangePct, null);
  assert.throws(() => sanitizePublicFood({ items: [{ ...sample(), today: 0, latestPrice: null }], generatedAt: 1 }), /kosong/);
});
