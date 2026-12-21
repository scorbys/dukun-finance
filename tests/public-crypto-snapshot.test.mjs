import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeCryptoMarkets, buildCryptoBubbles, sanitizeCryptoBubbles, sanitizeFuturesScan } from '../lib/public-crypto-snapshot.js';

const market = {id:'bitcoin',symbol:'btc',name:'Bitcoin',image:'https://coin-images.coingecko.com/coins/images/1/small/bitcoin.png',current_price:100,market_cap:1000,market_cap_rank:1,total_volume:50,price_change_percentage_24h:2,sparkline_in_7d:{price:[1,2,Infinity]},citizen_evidence:'@warga contoh kutipan'};

test('pasar dibatasi skema, domain gambar, dan jumlah data', () => {
  const result = sanitizeCryptoMarkets([market,{...market,id:'ethereum',image:'https://contoh.invalid/a',name:'@warga'},...Array(150).fill(market)]);
  assert.equal(result.length,100);
  assert.deepEqual(result[0].sparkline_in_7d.price,[1,2]);
  assert.equal(result[1].image,null);
  assert.equal(result[1].name,'BTC');
  assert(!JSON.stringify(result).includes('@warga'));
  assert.deepEqual(sanitizeCryptoMarkets(result),result);
  assert.throws(() => sanitizeCryptoMarkets({}));
});

test('sparkline besar dibatasi dan stabil saat disanitasi ulang', () => {
  const result = sanitizeCryptoMarkets(Array.from({length:100},(_,i) => ({...market,id:`coin${i}`,sparkline_in_7d:{price:Array.from({length:168},(_,j)=>j+0.123456789)}})));
  assert.ok(result.every(row => row.sparkline_in_7d.price.length <= 48));
  assert.deepEqual(sanitizeCryptoMarkets(result),result);
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < 200000);
});

test('gelembung hanya memakai kode kontrak Gate dan angka pasar', () => {
  const result = buildCryptoBubbles([market],[{contract:'BTC_USDT',note:'@warga'},{contract:'BTC_USDT@warga'}],123);
  assert.equal(result.coins[0].hasPerp,true);
  assert.equal(result.coins[0].change['24h'],2);
  assert.deepEqual(result.trending,[]);
  assert.deepEqual(sanitizeCryptoBubbles(result),result);
  assert(!JSON.stringify(result).includes('@warga'));
  assert.throws(() => sanitizeCryptoBubbles({}));
});

test('snapshot futures menyimpan setup valid dan membuang isi bebas', () => {
  const setup = {side:'LONG',type:'Trend pullback',grade:'B',confidence:60,entry:100,sl:90,tp1:115,tp2:130,notes:['@warga contoh kutipan']};
  const row = {base:'BTC',contract:'BTC_USDT',setup,citizen_evidence:'@warga contoh kutipan'};
  const input = {regime:{bias:'BULLISH',btc4hAboveEma50:true,btc1dAboveEma50:false},setups:[row,{...row,setup:{...setup,confidence:49}}],top24:[{...row,status:'lolos'},{...row,status:'lolos',setup:null}],scanned:10,poolSize:30,generatedAt:123};
  const result = sanitizeFuturesScan(input);
  assert.equal(result.setups.length,1);
  assert.equal(result.top24.length,1);
  assert.equal(result.setups[0].setup.entry,100);
  assert(!JSON.stringify(result).includes('@warga'));
  assert.deepEqual(sanitizeFuturesScan(result),result);
  assert.throws(() => sanitizeFuturesScan({...input,regime:{}}));
});
