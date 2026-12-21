import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFredObservations } from '../lib/treasury.js';

test('FRED API mengabaikan nilai hilang dan tanggal mendatang', () => {
  const result = parseFredObservations({observations:[{date:'2026-12-12',value:'9.0'},{date:'2026-12-11',value:'.'},{date:'2026-12-10',value:'5.01'},{date:'2026-12-09',value:'5.02'}]}, new Date('2026-12-11T12:00:00Z'));
  assert.deepEqual(result, {date:'2026-12-10',value:5.01,previous:5.02});
});
