import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateEvidence, publicData } from '../lib/privacy.js';

const actor = n => n.toString(16).padStart(16, '0');
const row = n => ({commodity:'beras',date:'2026-12-21',platform:'Threads',actorId:actor(n)});

test('agregat memerlukan lima aktor berbeda dalam setiap sel', () => {
  assert.deepEqual(aggregateEvidence(Array.from({length:10}, () => row(1))).items, []);
  assert.deepEqual(aggregateEvidence([row(1),row(2),row(3),row(4)]).items, []);
  const result = aggregateEvidence([row(1),row(2),row(3),row(4),row(5),row(5)]);
  assert.equal(result.items[0].count, '≥5');
  assert.equal(result.items[0].uniqueActors, '≥5');
  assert.equal(publicData(result).items[0].uniqueActors, '≥5');
  assert.deepEqual(publicData({items:[{count:100,uniqueActors:5}]}).items, []);
});

test('teks, nama bidang dan kutipan bebas dibuang rekursif', () => {
  const result = publicData({items:[{text:'Harga kata warga',title:'kutipan rahasia',actorId:actor(1),nested:{message:'kutipan rahasia'},value:1}], '@akun': 'rahasia'});
  assert.deepEqual(result, {items:[{value:1}]});
  assert.doesNotMatch(JSON.stringify(result), /kutipan|akun|actorId/);
});

test('label publik hanya cocok persis dengan daftar literal pada tiga bidang', () => {
  const output = publicData({items:[
    {label:'BI-Rate', name:'IHSG', title:'USD/IDR'},
    {label:'BI-Rate @warga', name:'kutipan rahasia', title:'https://threads.net/post/1'},
    {label:['BI-Rate'], name:2026, title:true},
    {label:'2026-12-21', name:'beras', title:'ok'},
    {text:'BI-Rate'},
  ]});
  assert.deepEqual(output, {items:[{label:'BI-Rate', name:'IHSG', title:'USD/IDR'}]});
});

test('tautan hanya HTTPS dan host tepercaya tepat', () => {
  const result = publicData({items:[
    {url:'https://www.bi.go.id/publikasi?akun=rahasia#kutipan'},
    {url:'https://www.bi.go.id.evil.example/publikasi'},
    {url:'http://www.bi.go.id/publikasi'},
    {url:'https://www.bi.go.id@evil.example/publikasi'},
    {url:'https://www.bi.go.id/%40akun'},
    {url:'https://www.bi.go.id/threads.net/post'},
  ]});
  assert.equal(result.items[0].url,'https://www.bi.go.id/');
  assert.equal(result.items.length, 3);
  for (const item of result.items) assert.equal(item.url,'https://www.bi.go.id/');
});

test('waktu dibulatkan dan hitungan tetap walau jumlah aktor bertambah', () => {
  assert.equal(publicData({timestamp:'2026-12-21T23:59:59.000Z'}).timestamp, '2026-12-21');
  const before = aggregateEvidence([row(1),row(2),row(3),row(4),row(5)]);
  const after = aggregateEvidence([row(1),row(2),row(3),row(4),row(5),row(6)]);
  assert.deepEqual(publicData(before),publicData(after));
});

test('objek privat kosong tidak menyisakan jumlah baris dan epoch dibulatkan', () => {
  const output = publicData({items:[{text:'satu'}, {text:'dua'}], timestamp:1797811200000});
  assert.deepEqual(output.items, []);
  assert.match(output.timestamp, /^\d{4}-\d{2}-\d{2}$/);
});

test('skema pasar hanya meneruskan simbol, angka, dan sektor yang dibatasi', async () => {
  const {publicMarketData} = await import('../lib/privacy.js');
  const result = publicMarketData('/api/stocks/snapshot',{sources:[{name:'@warga'}],items:[
    {symbol:'BBCA',name:'kutipan rahasia @warga',sector:'Financials',price:9000,date:'2026-12-21',url:'https://x.com/warga/post',extra:'kutipan rahasia'},
    {symbol:'@akun',price:3},{symbol:'THREADS',price:3},{symbol:'ABCD',sector:'kutipan rahasia',price:'@warga'},
  ]});
  assert.equal(result.items.length,2);
  assert.equal(result.items[0].name,'BBCA');
  assert.equal(result.items[0].price,9000);
  assert.equal(result.items[1].price,null);
  assert.equal(result.items[1].sector,'Tidak tersedia');
  assert.doesNotMatch(JSON.stringify(result),/warga|kutipan|x\.com/);
});

test('skema makro memakai label tetap dan menolak teks terselubung', async () => {
  const {publicMarketData} = await import('../lib/privacy.js');
  const result = publicMarketData('/api/macro',{items:[
    {id:'bi',label:'@warga',group:'kutipan rahasia',unit:'kutipan rahasia',value:6.25,previous:6,date:'2026-12-16',source:'Bank Indonesia',url:'https://www.bi.go.id/@warga'},
    {id:'toString',value:1},{id:'@warga',value:1},
  ],rateComparison:{differencePercent:1.5,warning:true,ecbDate:'@warga',jisdorDate:'2026-12-21',comment:'kutipan rahasia'}});
  assert.equal(result.items.length,1);
  assert.equal(result.items[0].label,'BI-Rate');
  assert.equal(result.items[0].value,6.25);
  assert.equal(result.items[0].url,'https://www.bi.go.id/');
  assert.equal(result.rateComparison.ecbDate,null);
  assert.doesNotMatch(JSON.stringify(result),/warga|kutipan/);
  assert.equal(publicMarketData('/api/social',{}),null);
});
