import test from 'node:test';
import assert from 'node:assert/strict';
import { backtestFairPrice, estimateFairPrice, parsePinkSheet } from '../lib/food-fair.js';

test('tidak mengarang kisaran ketika riwayat kurang', () => {
  const result = estimateFairPrice({}, {}, {}, '2026-12');
  assert.equal(result.status, 'data belum tersedia');
  assert.equal(result.low, undefined);
});
test('memakai rata-rata input tiga bulan sebelumnya dan tidak melatih bulan berjalan', () => {
  const local = {}, world = {}, fx = {};
  for (let i = 0; i < 20; i++) {
    const month = new Date(Date.UTC(2025, i, 1)).toISOString().slice(0,7);
    world[month] = 2; fx[month] = 10; local[month] = 100;
  }
  local['2026-08'] = 9999;
  const result = estimateFairPrice(local, world, fx, '2026-08');
  assert.equal(result.status, 'tersedia');
  assert.equal(result.samples, 16);
  assert.equal(result.low, 100);
  assert.equal(result.high, 100);
  assert.deepEqual(result.inputMonths, ['2026-05','2026-06','2026-07']);
});
test('kalibrasi usang atau input bulanan yang hilang tidak menghasilkan kisaran', () => {
  const local = {}, world = {}, fx = {};
  for (let i = 0; i < 48; i++) { const m = new Date(Date.UTC(2022, i, 1)).toISOString().slice(0,7); world[m] = 2; fx[m] = 10; if (i < 20) local[m] = 100; }
  assert.equal(estimateFairPrice(local, world, fx, '2025-12').status, 'data belum tersedia');
  delete world['2025-11'];
  assert.equal(estimateFairPrice(local, world, fx, '2025-12').status, 'data belum tersedia');
});
test('parser menolak workbook dengan header yang berubah', () => {
  assert.throws(() => parsePinkSheet('<row></row>', '<sst></sst>'), /Header/);
});
test('uji balik memakai 12 bulan sebelumnya tanpa melihat harga masa depan', () => {
  const local = {}, world = {}, fx = {};
  for (let i = 0; i < 48; i++) {
    const month = new Date(Date.UTC(2022, i, 1)).toISOString().slice(0, 7);
    world[month] = 2; fx[month] = 10; local[month] = 100;
  }
  local['2025-12'] = 100000;
  const result = backtestFairPrice(local, world, fx, '2025-12');
  assert.equal(result.tested, 12);
  assert.equal(result.coveragePct, 100);
  assert.equal(result.status, 'teruji');
  delete local['2025-06'];
  assert.equal(backtestFairPrice(local, world, fx, '2025-12').status, 'data belum cukup');
});
test('cakupan di bawah 60 persen menandai model belum andal', () => {
  const local = {}, world = {}, fx = {};
  for (let i = 0; i < 48; i++) {
    const month = new Date(Date.UTC(2022, i, 1)).toISOString().slice(0, 7);
    world[month] = 2; fx[month] = 10; local[month] = i < 35 ? 100 : 100 * 2 ** (i - 34);
  }
  const result = backtestFairPrice(local, world, fx, '2025-12');
  assert.equal(result.tested, 12);
  assert.ok(result.coveragePct < 60);
  assert.equal(result.status, 'model belum andal');
});
