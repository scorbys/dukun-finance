import test from 'node:test';
import assert from 'node:assert/strict';
import {updateStockObservations} from '../lib/stock-observations.js';
test('rekam hanya cuplikan hari dan jam bursa dengan OHLC dari pengamatan', () => {
  const at=Date.parse('2026-12-04T03:00:00Z');
  const row={Code:'BBCA', Last:100, LastDate:'2026-12-04T10:00:00'};
  let data=updateStockObservations({},[row],at);
  data=updateStockObservations(data,[{...row,Last:110}],at+600000);
  data=updateStockObservations(data,[{...row,Last:95}],at+1200000);
  assert.deepEqual([data.BBCA[0].first,data.BBCA[0].high,data.BBCA[0].low,data.BBCA[0].last],[100,110,95,95]);
  assert.equal(updateStockObservations(data,[row],Date.parse('2026-12-05T03:00:00Z')),data);
  assert.deepEqual(updateStockObservations({},[{...row,LastDate:'2026-12-03'}],at),{});
});
