import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreProjection, sessionDate, baseDescription } from '../lib/projection-report.js';
const point = (day, close) => ({t: Date.parse(`2026-12-${day}T00:00:00Z`), close});
const row = { createdDate: '2026-12-04', steps: 1, base: 100, price: 105, low: 95, high: 110 };
test('basis saham intraday diberi waktu proyeksi dan basis sesi lampau dibedakan', () => {
  const stock = {kind:'stock', createdDate:'2026-12-10', baseDate:'2026-12-10', createdAt:'2026-12-10T05:20:12Z'};
  assert.equal(baseDescription(stock), 'Basis intraday · proyeksi 12.20 WIB');
  assert.equal(baseDescription({...stock, baseDate:'2026-12-09'}), 'Harga dasar sesi sebelumnya');
  assert.match(baseDescription({...stock, createdAt:'2026-12-10T10:00:00Z'}), /belum dipastikan/);
});
test('menunggu harga hari yang sudah final dan mengukur arah, pita, dan galat', () => {
  assert.equal(scoreProjection(row, [point('05', 106)], Date.parse('2026-12-05T12:00:00Z')), null);
  const result = scoreProjection(row, [point('05', 106)], Date.parse('2026-12-06T12:00:00Z'));
  assert.equal(result.directionCorrect, true); assert.equal(result.insideBand, true); assert.equal(result.actualDate, '2026-12-05'); assert.ok(Math.abs(result.errorPct - (105 / 106 - 1) * 100) < 1e-10);
});
test('saham memakai tanggal WIB dan menunggu penutupan historis, bukan cuplikan sesi berikutnya', () => {
  const stock = {...row, kind:'stock', createdDate:'2026-12-09'};
  const p = (day, close, extra={}) => ({t:Date.parse(`2026-12-${day}T00:00:00+07:00`), close, ...extra});
  assert.equal(sessionDate(p('10', 5312.35), 'stock'), '2026-12-10');
  const now = Date.parse('2026-12-11T03:00:00Z');
  assert.equal(scoreProjection(stock, [p('10', 5312.35, {reportHistorical:true}), p('11', 5267.18)], now), null);
  const result = scoreProjection(stock, [p('10', 5300, {reportHistorical:true, reportClose:5312.35}), p('11', 5267.18, {reportHistorical:true})], now);
  assert.equal(result.actualDate, '2026-12-10'); assert.equal(result.actual, 5312.35);
  assert.equal(scoreProjection(stock, [p('11', 5267.18, {reportHistorical:true}), p('14', 5200, {reportHistorical:true})], Date.parse('2026-12-15T03:00:00Z')), null);
});
test('horizon sesi menghitung observasi unik dan menunggu bila kurang', () => {
  const weekly = {...row, steps: 2}; const points = [point('07', 90), point('07', 91), point('08', 92)];
  assert.equal(scoreProjection(weekly, points, Date.parse('2026-12-08T12:00:00Z')), null);
  const result = scoreProjection(weekly, points, Date.parse('2026-12-09T12:00:00Z'));
  assert.equal(result.actual, 92); assert.equal(result.directionCorrect, false); assert.equal(result.insideBand, false);
});
