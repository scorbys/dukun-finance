import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTreasuryCsv } from '../lib/treasury.js';

test('Treasury CSV selects latest valid 10-year rates in date order', () => {
  const csv = 'Date,1 Mo,10 Yr,30 Yr\n11/19/2026,4.0,5.04,5.1\n11/20/2026,4.1,4.92,5.0\n11/18/2026,4.2,N/A,5.2';
  assert.deepEqual(parseTreasuryCsv(csv), { date: '2026-11-20', value: 4.92, previous: 5.04 });
});
test('Treasury CSV rejects missing data and missing columns', () => {
  assert.throws(() => parseTreasuryCsv('Date,1 Mo\n11/20/2026,4.2'));
  assert.throws(() => parseTreasuryCsv('Date,10 Yr\n11/20/2026,N/A'));
});

test('FRED DGS10 melewati data kosong dan mengurutkan tanggal', async () => {
  const { parseFredCsv } = await import('../lib/treasury.js');
  assert.deepEqual(parseFredCsv('observation_date,DGS10\n2026-12-02,5.07\n2026-12-03,\n2026-12-04,5.01\n'), { date: '2026-12-04', value: 5.01, previous: 5.07 });
  assert.throws(() => parseFredCsv('date,other\n2026-12-04,5.01'));
});
