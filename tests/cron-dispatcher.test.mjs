import test from 'node:test';
import assert from 'node:assert/strict';
import { createCronDispatcher } from '../lib/cron-dispatcher.js';

function memoryStorage() {
  let value = null, queue = Promise.resolve();
  return { update(_collection, _id, fn) { const next = queue.then(() => { value = fn(value); return structuredClone(value); }); queue = next.catch(() => {}); return next; }, read: () => structuredClone(value) };
}
const jobs = [{ name:'satu', intervalMs:60_000, estimatedMs:100 }, { name:'dua', intervalMs:60_000, estimatedMs:100 }];

test('lock bersama mencegah dispatcher bersamaan dan menyimpan interval', async () => {
  const storage = memoryStorage(); let now = 100_000, release;
  const hold = new Promise(resolve => { release = resolve; });
  let entered; const started = new Promise(resolve => { entered = resolve; });
  let calls = 0;
  const dispatcher = createCronDispatcher({ storage, jobs, clock:() => now, budgetMs:1000, reserveMs:100, leaseMs:2000, runners:{ satu:async () => { calls++; entered(); await hold; }, dua:async () => { calls++; } } });
  const first = dispatcher(); await started;
  assert.equal((await dispatcher()).locked, true);
  release(); assert.deepEqual((await first).completed, ['satu', 'dua']);
  assert.deepEqual((await dispatcher()).completed, []);
  now += 60_000;
  assert.deepEqual((await dispatcher()).completed, ['satu', 'dua']);
  assert.equal(calls, 4);
  assert.equal(storage.read().owner, null);
});

test('gagal dicatat dan ditunda sampai interval berikutnya', async () => {
  const storage = memoryStorage(); let calls = 0;
  const dispatcher = createCronDispatcher({storage, jobs:jobs.slice(0,1), clock:() => 100_000, budgetMs:1000, reserveMs:100, leaseMs:2000, runners:{satu:async () => { calls++; throw new Error('contoh'); }}});
  assert.deepEqual((await dispatcher()).failed, ['satu']);
  assert.deepEqual((await dispatcher()).failed, []);
  assert.equal(calls, 1);
  assert.equal(storage.read().jobs.satu.status, 'gagal');
});

test('tugas berikut ditunda saat sisa anggaran tidak cukup', async () => {
  const storage = memoryStorage(); let now = 100_000;
  const dispatcher = createCronDispatcher({storage, jobs, clock:() => now, budgetMs:1000, reserveMs:100, leaseMs:2000, runners:{satu:async () => { now += 850; }, dua:async () => { throw new Error('tidak boleh dipanggil'); }}});
  const result = await dispatcher();
  assert.deepEqual(result.completed, ['satu']);
  assert.deepEqual(result.deferred, ['dua']);
});

test('signal abort diteruskan ke tugas yang mendukung pembatalan', async () => {
  const storage = memoryStorage();
  const dispatcher = createCronDispatcher({storage, jobs:[{ ...jobs[0], estimatedMs:1 }], budgetMs:50, reserveMs:10, leaseMs:100, runners:{satu:({signal}) => new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(new Error('dibatalkan')), {once:true}); setTimeout(resolve, 150); })}});
  assert.deepEqual((await dispatcher()).failed, ['satu']);
  assert.equal(storage.read().owner, null);
});
