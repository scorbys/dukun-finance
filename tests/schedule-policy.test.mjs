import test from 'node:test';
import assert from 'node:assert/strict';
import { SCHEDULE_JOBS, jobIsDue, planScheduledJobs } from '../lib/schedule-policy.js';

const monday = Date.parse('2026-12-21T02:00:00Z'); // 09.00 WIB
const job = name => SCHEDULE_JOBS.find(item => item.name === name);

test('awal kosong menjadwalkan seluruh tugas sesuai anggaran', () => {
  assert.deepEqual(planScheduledJobs({}, { now: monday }).selected,
    ['kripto', 'saham', 'berita', 'makro', 'pangan']);
});

test('interval inklusif dan jitter berdasarkan waktu percobaan tersimpan', () => {
  const state = { lastRun: new Date(monday).toISOString() };
  assert.equal(jobIsDue(job('kripto'), state, monday + 15 * 60_000 - 1), false);
  assert.equal(jobIsDue(job('kripto'), state, monday + 15 * 60_000), true);
  assert.equal(jobIsDue(job('berita'), state, monday + 29 * 60_000), false);
  assert.equal(jobIsDue(job('berita'), state, monday + 30 * 60_000), true);
  assert.equal(jobIsDue(job('makro'), state, monday + 86_400_000), true);
});

test('saham hanya pada sesi bursa WIB, termasuk istirahat dan akhir pekan', () => {
  assert.equal(jobIsDue(job('saham'), {}, Date.parse('2026-12-21T01:59:59Z')), false);
  assert.equal(jobIsDue(job('saham'), {}, monday), true);
  assert.equal(jobIsDue(job('saham'), {}, Date.parse('2026-12-21T05:00:00Z')), false);
  assert.equal(jobIsDue(job('saham'), {}, Date.parse('2026-12-21T09:00:00Z')), false);
  assert.equal(jobIsDue(job('saham'), {}, Date.parse('2026-12-26T03:00:00Z')), false);
});

test('penutupan diproses sekali per hari bursa dan tidak pada akhir pekan', () => {
  const close={name:'saham-close',marketClose:true,intervalMs:86400000};
  const time=Date.parse('2026-12-21T09:00:00Z');
  assert.equal(jobIsDue(close,{},time-1),false);
  assert.equal(jobIsDue(close,{},time),true);
  assert.equal(jobIsDue(close,{lastRun:time},time+3600000),false);
  assert.equal(jobIsDue(close,{},Date.parse('2026-12-26T09:00:00Z')),false);
});

test('kegagalan menunggu interval dan jam mundur tidak mengunci penjadwal', () => {
  assert.equal(jobIsDue(job('kripto'), { lastRun: monday, lastSuccess: monday - 86_400_000 }, monday + 1000), false);
  assert.equal(jobIsDue(job('kripto'), { lastRun: monday + 60_000 }, monday), true);
  assert.equal(jobIsDue(job('kripto'), { lastRun: 'salah' }, monday), true);
});

test('estimasi tepat sama dengan sisa anggaran boleh dipilih', () => {
  const result = planScheduledJobs({}, { now: monday, budgetMs: 8_000, reserveMs: 2_000 });
  assert.deepEqual(result.selected, ['kripto', 'saham']);
  assert.deepEqual(result.deferred, ['berita', 'makro', 'pangan']);
  assert.equal(result.remainingBudgetMs, 0);
  assert.throws(() => planScheduledJobs({}, { now: monday, budgetMs: -1 }), TypeError);
});
