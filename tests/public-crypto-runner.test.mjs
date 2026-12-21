import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicCrypto, sanitizeFuturesTickers } from '../lib/public-crypto-runner.js';

const market = [{id:'bitcoin',symbol:'btc',name:'Bitcoin',current_price:10,market_cap:100,total_volume:2}];
const tickers = [{contract:'BTC_USDT',last:'10',change_percentage:'1',volume_24h_quote:'50',funding_rate:'0.01',notes:'private data'}];
const source = async url => new Response(JSON.stringify(url.includes('coingecko') ? market : tickers), {status:200});

test('memuat hanya proyeksi pasar dan kontrak tepercaya', async () => {
  const result = await loadPublicCrypto({fetchImpl:source,now:()=>1000});
  assert.equal(result.markets[0].id,'bitcoin');
  assert.equal(result.bubbles.coins[0].hasPerp,true);
  assert.deepEqual(result.futures,{tickers:[{contract:'BTC_USDT',last:10,changePercentage:1,volume24hQuote:50,fundingRate:0.01}],generatedAt:1000});
  assert.ok(!JSON.stringify(result).includes('private data'));
});

test('filter menolak kontrak dan angka tidak valid serta membuang field lain', () => {
  const result = sanitizeFuturesTickers({generatedAt:1,tickers:[...tickers,{contract:'BAD/USDT',last:1},{contract:'ETH_USDT',last:'NaN'}]});
  assert.equal(result.tickers.length,1);
  assert.deepEqual(sanitizeFuturesTickers(result),result);
});

test('signal menghentikan fetch yang macet', async () => {
  const controller = new AbortController();
  const promise = loadPublicCrypto({fetchImpl:()=>new Promise(()=>{}), signal:controller.signal});
  controller.abort();
  await assert.rejects(promise,/dibatalkan/);
});

test('menolak respons besar dan gagal jika sumber kosong', async () => {
  await assert.rejects(loadPublicCrypto({fetchImpl:async()=>new Response('x',{headers:{'content-length':String(3 * 1024 * 1024)}})}),/besar/);
  await assert.rejects(loadPublicCrypto({fetchImpl:async()=>new Response('[]')}),/tersedia/);
});
