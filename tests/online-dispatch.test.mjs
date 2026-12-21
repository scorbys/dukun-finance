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
  const crypto = { markets:[{id:'bitcoin',symbol:'btc',name:'Bitcoin',current_price:10}], bubbles:{coins:[{id:'bitcoin',symbol:'BTC'}],generatedAt:now}, futures:{tickers:[{contract:'BTC_USDT',last:10}],generatedAt:now} };
  const food = {generatedAt:now,items:[{id:'1',name:'Beras Premium',unit:'Rp/kg',today:10000,yesterday:9000,reportedToday:true}]};
  const news = {items:[{source:'ANTARA',title:'Ekonomi nasional',link:'https://www.antaranews.com/berita/123',publishedAt:now,quote:'kutipan warga sintetis'}]};
  const dispatch = createOnlineDispatcher(storage,{retention:async()=>0,news:async()=>news,crypto:async()=>crypto,food:async()=>food,curated:async()=>{throw new Error('skip')}});
  const result = await dispatch();
  assert.deepEqual(result.completed,['retensi','kripto','berita','pangan']);
  for (const route of ['/api/news','/api/crypto/markets','/api/crypto/bubbles','/api/futures/tickers','/api/pangan']) {
    const snapshot = await readOnlineSnapshot(storage,route);
    assert.ok(snapshot,route); assert.match(snapshot.cacheControl,/s-maxage=/); assert.doesNotMatch(JSON.stringify(snapshot),/kutipan warga/);
  }
  assert.ok(await readOnlineSnapshot(storage,'/api/pangan',new URLSearchParams('province=&city=&level=3')));
  assert.equal(await readOnlineSnapshot(storage,'/api/pangan',new URLSearchParams('province=31')),null);
  assert.equal(await readOnlineSnapshot(storage,'/api/news',new URLSearchParams('q=anything')),null);
  assert.equal(await readOnlineSnapshot(storage,'/api/news',new URLSearchParams(),now+90000000),null);
  assert.deepEqual((await dispatch()).completed,[]);
});
