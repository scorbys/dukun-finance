import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateCooperative } from '../web/src/lib/cooperative.ts';

test('anuitas dan pembanding gerai sesuai contoh', () => {
  const result = calculateCooperative(3_000_000_000, 6, 72, 1_128_000, 30, 10);
  assert.equal(Math.round(result.monthly), 49_718_664);
  assert.equal(result.profit, 3_384_000);
  assert.equal((result.ratio * 100).toFixed(1), '6.8');
  assert.equal(Math.ceil(result.principalMonths), 887);
});

test('bunga nol dan masukan tidak valid', () => {
  assert.equal(calculateCooperative(1200, 0, 12, 0, 0, 0).monthly, 100);
  const result = calculateCooperative(1200, 6, 0, 100, 32, 10);
  assert.equal(result.monthly, null);
  assert.equal(result.profit, null);
});
