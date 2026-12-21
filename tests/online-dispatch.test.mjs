import test from 'node:test';
import assert from 'node:assert/strict';
import { createOnlineDispatcher, readOnlineSnapshot } from '../lib/online-dispatch.js';

function memory() {
  const rows = new Map();
  return {
    async get(c,id) { return rows.get(`${c}:${id}`) ?? null; },
    async update(c,id,fn) { const key = `${c}:${id}`, value = fn(rows.get(key) ?? null); rows.set(key,value); return value; },
  };
}

test('dispatcher menerbitkan data siap saji dan menolak query di luar cakupan nasional', async () => {
  const storage = memory(), now = Date.now();
  await storage.update('scheduler_status','dispatcher_v1',() => ({jobs:Object.fromEntries(['saham','saham-close','makro'].map(name=>[name,{lastRun:now}]))}));
  const crypto = { markets:[{id:'bitcoin',symbol:'btc',name:'Bitcoin',current_price:10}], bubbles:{coins:[{id:'bitcoin',symbol:'BTC'}],generatedAt:now}, futures:{tickers:[{contract:'BTC_USDT',last:10}],generatedAt:now} };
  const food = {generatedAt:now,items:[{id:'1',name:'Beras Premium',unit:'Rp/kg',today:10000,yesterday:9000,reportedToday:true}]};
  const news = {items:[{source:'ANTARA',title:'Ekonomi nasional',link:'https://www.antaranews.com/berita/123',publishedAt:now,quote:'kutipan warga sintetis'}]};
  const dispatch = createOnlineDispatcher(storage,{retention:async()=>0,news:async()=>news,crypto:async()=>crypto,food:async()=>food,curated:async()=>{throw new Error('skip')}});
  const result = await dispatch();
  assert.deepEqual(result.completed,['retensi','pangan','kripto','berita']);
  for (const route of ['/api/news','/api/crypto/markets','/api/crypto/bubbles','/api/futures/tickers','/api/pangan']) {
    const snapshot = await readOnlineSnapshot(storage,route);
    assert.ok(snapshot,route); assert.match(snapshot.cacheControl,/s-maxage=/); assert.doesNotMatch(JSON.stringify(snapshot),/kutipan warga/);
  }
  assert.ok(await readOnlineSnapshot(storage,'/api/pangan',new URLSearchParams('province=&city=&level=3')));
  assert.equal(await readOnlineSnapshot(storage,'/api/pangan',new URLSearchParams('province=31')),null);
  assert.equal(await readOnlineSnapshot(storage,'/api/news',new URLSearchParams('q=anything')),null);
  assert.equal(await readOnlineSnapshot(storage,'/api/news',new URLSearchParams(),now+90000000),null);
  const oldFood = await readOnlineSnapshot(storage,'/api/pangan',new URLSearchParams(),now+7*86400000);
  assert.equal(oldFood.data.generatedAt,now);
  assert.match(oldFood.cacheControl,/s-maxage=300/);
  assert.deepEqual((await dispatch()).completed,[]);
});

test('kegagalan pangan mempertahankan snapshot lama dan tidak langsung mencoba ulang', async () => {
  const storage = memory(), now = Date.now();
  const food = {generatedAt:now-7*86400000,items:[{id:'1',name:'Beras Premium',unit:'Rp/kg',today:10000,reportedToday:true}]};
  await storage.update('scheduler_status','dispatcher_v1',() => ({snapshots:{pangan:{value:food,savedAt:now-7*86400000}},jobs:Object.fromEntries(['retensi','kripto','berita','kurasi','saham','saham-close','makro'].map(name=>[name,{lastRun:now}]))}));
  let attempts = 0;
  const dispatch = createOnlineDispatcher(storage,{food:async()=>{attempts++; throw new Error('timeout');}});
  assert.deepEqual((await dispatch()).failed,['pangan']);
  const snapshot = await readOnlineSnapshot(storage,'/api/pangan');
  assert.equal(snapshot.data.generatedAt,food.generatedAt);
  assert.equal(snapshot.data.items[0].today,10000);
  await dispatch();
  assert.equal(attempts,1);
});

test('jadwal pasar menerbitkan snapshot dan mempertahankannya saat sumber gagal', async () => {
  let now=Date.parse('2026-12-21T02:00:00Z');
  const storage=memory();
  await storage.update('scheduler_status','dispatcher_v1',()=>({jobs:Object.fromEntries(['retensi','pangan','kripto','berita','kurasi'].map(name=>[name,{lastRun:now}]))}));
  let fail=false;
  const dispatch=createOnlineDispatcher(storage,{clock:()=>now,stocks:async()=>{if(fail) throw Error('429');return {items:[{symbol:'BBCA',price:100,private:'@warga'}]}},macro:async()=>({items:[{id:'bi',value:6.25,private:'@warga'}]})});
  assert.deepEqual((await dispatch()).completed,['saham','makro']);
  const first=await readOnlineSnapshot(storage,'/api/stocks/snapshot',new URLSearchParams(),now);
  assert.equal(first.data.items[0].price,100);assert.doesNotMatch(JSON.stringify(first),/@warga|private/);
  assert.equal((await readOnlineSnapshot(storage,'/api/macro',new URLSearchParams(),now)).data.items[0].value,6.25);
  now+=900000;fail=true;
  await storage.update('scheduler_status','dispatcher_v1',state=>({...state,jobs:{...state.jobs,kripto:{lastRun:now}}}));
  assert.ok((await dispatch()).failed.includes('saham'));
  const old=await readOnlineSnapshot(storage,'/api/stocks/snapshot',new URLSearchParams(),now);
  assert.equal(old.savedAt,first.savedAt);assert.equal(old.stale,true);
});
