import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeIhsgOhlcv, updateObservedSnapshot } from '../lib/ihsg-chart.js';

test('gabung berdasarkan tanggal WIB, pertahankan penutupan resmi dan tolak OHLC yang tak cocok', () => {
  const official = [{ t: Date.parse('2026-12-03T17:00:00Z'), close: 100 }, { t: Date.parse('2026-12-04T17:00:00Z'), close: 110 }];
  const yahoo = [{ t: Date.parse('2026-12-04T02:00:00Z'), open: 98, high: 103, low: 95, close: 101, volume: 123 }, { t: Date.parse('2026-12-05T02:00:00Z'), open: 99, high: 105, low: 95, close: 100, volume: 55 }];
  assert.deepEqual(mergeIhsgOhlcv(official, yahoo), [{ t: official[0].t, o: 98, h: 103, l: 95, c: 100, v: 123 }]);
});
test('snapshot menyimpan pengamatan pertama dan rentang teramati tanpa mengklaim harga pembukaan', () => {
  const first = Date.parse('2026-12-04T03:00:00Z');
  let rows = updateObservedSnapshot([], first, 100); rows = updateObservedSnapshot(rows, first + 600000, 105); rows = updateObservedSnapshot(rows, first + 1200000, 98);
  assert.equal(rows[0].first, 100); assert.equal(rows[0].high, 105); assert.equal(rows[0].low, 98); assert.equal(rows[0].last, 98); assert.equal(rows[0].firstAt, first);
});
test('cocokkan tanggal kalender Jakarta, termasuk bar Yahoo sebagian', () => {
  const official = [{ t: Date.parse('2026-12-01T17:00:00Z'), close: 5434.58 }, { t: Date.parse('2026-12-03T17:00:00Z'), close: 5410.69 }];
  const yahoo = [{ t: Date.parse('2026-12-02T02:00:00Z'), open: 5480.56, high: 5493.83, low: 5401.19, close: 5434.58, volume: 280800000 }, { t: Date.parse('2026-12-04T02:00:00Z'), open: 5411, high: 5420, low: 5400, close: null, volumeObserved: false }];
  assert.deepEqual(mergeIhsgOhlcv(official, yahoo), [{ t: official[0].t, o: 5480.56, h: 5493.83, l: 5401.19, c: 5434.58, v: 280800000 }, { t: official[1].t, o: 5411, h: 5420, l: 5400, c: 5410.69, partial: true }]);
});

test('candle rekaman memakai cuplikan teramati dan menolak rekaman rusak', async () => {
  const { recordedCandles } = await import('../lib/ihsg-chart.js');
  const candles = recordedCandles([{date:'2026-12-04',first:100,high:105,low:98,last:101}, {date:'2026-12-05',first:100,high:99,low:98,last:101}]);
  assert.deepEqual(candles, [{t:Date.parse('2026-12-04T00:00:00+07:00'),o:100,h:105,l:98,c:101,recorded:true}]);
});
