import test from 'node:test';
import assert from 'node:assert/strict';
import { createCronDispatcher, readDispatcherSnapshot } from '../lib/cron-dispatcher.js';

function memoryStorage() {
  let value = null, queue = Promise.resolve();
  return { update(_collection, _id, fn) { const next = queue.then(() => { value = fn(value); return structuredClone(value); }); queue = next.catch(() => {}); return next; }, async get() { await queue; return structuredClone(value); }, read: () => structuredClone(value) };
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

test('snapshot diterbitkan atomik dan dibatasi ukurannya', async () => {
  const storage = memoryStorage();
  const dispatcher = createCronDispatcher({storage, jobs:jobs.slice(0,1), clock:() => 100_000, budgetMs:1000, reserveMs:100, leaseMs:2000, runners:{satu:async ({publish}) => {
    await assert.rejects(publish({huge:'a'.repeat(300_000)}), /terlalu besar/);
    assert.equal(await publish({items:[1,2]}), true);
  }}});
  assert.deepEqual((await dispatcher()).completed, ['satu']);
  assert.deepEqual((await readDispatcherSnapshot(storage,'satu')).value, {items:[1,2]});
});

test('pemilik lama tidak dapat menimpa snapshot setelah lease diambil alih', async () => {
  const storage = memoryStorage(); let now = 100_000, release, entered;
  const hold = new Promise(resolve => { release = resolve; });
  const running = new Promise(resolve => { entered = resolve; });
  let firstPublish;
  const dispatcher = createCronDispatcher({storage, jobs:jobs.slice(0,1), clock:() => now, budgetMs:1000, reserveMs:100, leaseMs:2000, runners:{satu:async ({publish}) => {
    if (!firstPublish) { firstPublish = publish; entered(); await hold; }
    else assert.equal(await publish({version:'baru'}),true);
  }}});
  const first = dispatcher(); await running;
  now += 60_000;
  assert.deepEqual((await dispatcher()).completed,['satu']);
  assert.equal(await firstPublish({version:'lama'}),false);
  release(); await first;
  assert.deepEqual((await readDispatcherSnapshot(storage,'satu')).value,{version:'baru'});
});

test('publikasi ditolak setelah signal abort atau tenggat', async () => {
  const storage = memoryStorage(); let attempt;
  const dispatcher = createCronDispatcher({storage, jobs:[{...jobs[0],estimatedMs:1}], budgetMs:50, reserveMs:10, leaseMs:100, runners:{satu:async ({signal,publish}) => {
    await new Promise(resolve => signal.addEventListener('abort',resolve,{once:true}));
    attempt = await publish({value:1});
  }}});
  // Timer penguji menjaga event loop tetap hidup sampai pembatalan dispatcher.
  const keepAlive = setTimeout(() => {},200);
  try { assert.deepEqual((await dispatcher()).failed,['satu']); } finally { clearTimeout(keepAlive); }
  assert.equal(attempt,false);
  assert.equal(await readDispatcherSnapshot(storage,'satu'),null);
});
