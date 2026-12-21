import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapshotStats } from '../lib/idx.js';
test('statistik snapshot memakai 20 volume sebelum laporan terakhir dan menghitung kenaikan teramati', () => {
  const points = Array.from({length:21}, (_,i) => ({t:i, close:100+i, volume:i===20?200:100}));
  assert.deepEqual(snapshotStats(points), {days:21, averageVolume20:100, volumeRatio20:2, risingObserved:20});
  assert.equal(snapshotStats(points.slice(1)).volumeRatio20, null);
  points[2].volume = null;
  assert.equal(snapshotStats(points).averageVolume20, null);
});
