import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

const run = (...args) => spawnSync(process.execPath, ['scripts/usage-estimate.js', ...args], {encoding:'utf8'});

test('menghitung jadwal bulan dan request yang melewati cache', () => {
  const result = run('--month','2026-12','--visitor-get','1000','--cache-hit-percent','90','--post-requests','7');
  assert.equal(result.status,0);
  const data = JSON.parse(result.stdout);
  assert.equal(data.days,31);
  assert.equal(data.weekdays,23);
  assert.deepEqual(data.jobs,{stock:644,crypto:2976,news:1488,daily:31});
  assert.equal(data.scheduledInvocations,3007);
  assert.equal(data.requestInvocations,107);
  assert.equal(data.totalInvocations,3114);
  assert.ok(data.cpuHours > 0);
});

test('menolak masukan salah dan dapat menghapus cadangan harian', () => {
  assert.equal(run('--month','2026-13').status,1);
  assert.equal(run('--cache-hit-percent','101').status,1);
  assert.equal(run('--daily-fallback','2').status,1);
  const data=JSON.parse(run('--month','2024-02','--daily-fallback','0').stdout);
  assert.equal(data.days,29);
  assert.equal(data.scheduledInvocations,2784);
});
