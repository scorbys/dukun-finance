import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { recordFoodHistory } from '../lib/food-history.js';

test('snapshot terpisah menurut wilayah dan hanya menghitung laporan yang ada', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'food-history-'));
  try {
    const item = { id: 1, today: null, yesterday: 100, yesterdayDate: '01-12-2026', reportedToday: false };
    let [result] = recordFoodHistory([item], 'nasional', { dir, date: '2026-12-02' });
    assert.equal(result.latestChangePct, null);
    assert.equal(result.trend7d, null);
    [result] = recordFoodHistory([{ ...item, today: 110, reportedToday: true }], 'nasional', { dir, date: '2026-12-09' });
    assert.ok(Math.abs(result.latestChangePct - 10) < 1e-9);
    assert.equal(result.trend7d.date, '2026-12-01');
    assert.equal(result.trend30d, null);
    [result] = recordFoodHistory([{ ...item, yesterday: null }], 'jakarta', { dir, date: '2026-12-09' });
    assert.equal(result.latestPrice, null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
