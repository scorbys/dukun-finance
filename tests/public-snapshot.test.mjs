import test from 'node:test';
import assert from 'node:assert/strict';
import { createPublicSnapshotStore } from '../lib/public-snapshot.js';

function fixture() {
  const records = new Map();
  let time = 1_000_000;
  const storage = {
    async get(collection, id) { assert.equal(collection, 'cache'); return records.get(id) ?? null; },
    async put(collection, id, value) { assert.equal(collection, 'cache'); records.set(id, value); },
  };
  const routes = { '/api/market': {
    params: { interval:['day','week'], asset:['A','B'] }, maxAgeSeconds:60, staleSeconds:120,
    sanitize: data => ({value:typeof data?.value === 'number' ? data.value : null}),
  } };
  const snapshots = createPublicSnapshotStore({storage, routes, now:()=>time});
  return {records, storage, routes, snapshots, setTime:value => {time=value;}};
}

test('snapshot hanya menyimpan hasil skema dan kunci tidak bergantung urutan query', async () => {
  const {snapshots,records} = fixture();
  assert.equal(await snapshots.put('/api/market',new URLSearchParams('asset=A&interval=day'),{value:5,private:'@warga'}),true);
  assert.doesNotMatch(JSON.stringify([...records.values()]), /warga|private/);
  const result = await snapshots.get('/api/market',new URLSearchParams('interval=day&asset=A'));
  assert.deepEqual(result.data,{value:5});
  assert.equal(result.cacheControl,'public, s-maxage=60, stale-while-revalidate=120');
});

test('parameter tidak dikenal, berulang, atau bernilai bebas ditolak tanpa membaca atau menulis', async () => {
  const {snapshots,records} = fixture();
  for (const query of ['asset=A&asset=B','asset=siapa-saja','x=y']) {
    assert.equal(await snapshots.put('/api/market',new URLSearchParams(query),{value:1}),false);
    assert.equal(await snapshots.get('/api/market',new URLSearchParams(query)),null);
  }
  assert.equal(await snapshots.get('/api/private'),null);
  assert.equal(records.size,0);
});

test('usia cache mengurangi batas CDN dan data kedaluwarsa tidak diberikan', async () => {
  const {snapshots,setTime} = fixture();
  await snapshots.put('/api/market',new URLSearchParams(),{value:5});
  setTime(1_030_000);
  assert.equal((await snapshots.get('/api/market')).cacheControl,'public, s-maxage=30, stale-while-revalidate=120');
  setTime(1_090_000);
  assert.equal((await snapshots.get('/api/market')).cacheControl,'public, s-maxage=0, stale-while-revalidate=90');
  setTime(1_180_000);
  assert.equal(await snapshots.get('/api/market'),null);
});

test('snapshot yang dikonfigurasi bertahan tetap diberi penanda basi', async () => {
  const {storage, routes, setTime} = fixture();
  routes['/api/market'].retainExpired = true;
  const snapshots = createPublicSnapshotStore({storage,routes,now:()=>current});
  let current = 1_000_000;
  await snapshots.put('/api/market',new URLSearchParams(),{value:5});
  current += 7 * 86400_000;
  const result = await snapshots.get('/api/market');
  assert.equal(result.stale,true);
  assert.equal(result.savedAt,1_000_000);
  assert.equal(result.cacheControl,'public, s-maxage=0, stale-while-revalidate=0');
  setTime(current);
});

test('skema diterapkan kembali saat membaca dan rekaman rusak ditolak', async () => {
  const {snapshots,records} = fixture();
  await snapshots.put('/api/market',new URLSearchParams(),{value:2});
  const record = [...records.values()][0];
  record.data.private = '@warga';
  assert.deepEqual((await snapshots.get('/api/market')).data,{value:2});
  record.savedAt = Infinity;
  assert.equal(await snapshots.get('/api/market'),null);
});

test('konfigurasi tak terbatas dan keluaran terlalu besar ditolak', async () => {
  const {storage} = fixture();
  assert.throws(() => createPublicSnapshotStore({storage,routes:{'/api/x':{sanitize:x=>x,maxAgeSeconds:60,staleSeconds:0,params:{x:[]}}}}));
  const snapshots = createPublicSnapshotStore({storage,maxBytes:4,routes:{'/api/x':{sanitize:x=>x,maxAgeSeconds:60,staleSeconds:0}}});
  await assert.rejects(snapshots.put('/api/x',new URLSearchParams(),{larger:true}),RangeError);
});
