import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventStudy } from '../lib/event-study.js';
const day = 86400000;
const points = Array.from({length: 320}, (_,i) => ({ t: Date.UTC(2025,0,1)+i*day, close: 100+i*.001 }));
test('tidak menampilkan hasil bila observasi pascaberita belum tersedia', () => assert.deepEqual(eventStudy(points, Date.UTC(2027,0,1)).results, []));
test('pergerakan ekstrem terdeteksi dengan koreksi multipengujian dan hanya dari data sebelumnya', () => {
  const rows = points.map((p,i) => ({...p,close:i >= 300 ? p.close*1.5 : p.close}));
  const result = eventStudy(rows, Date.UTC(2025,0,1)+299*day);
  assert.ok(result.results.some(x => x.horizon === 0 && x.pAdjusted <= .05));
});
test('data dasar kurang dari 30 jendela tidak menghasilkan klaim', () => assert.deepEqual(eventStudy(points.slice(0,20), points[15].t).results, []));
