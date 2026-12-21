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
  assert.equal(publicData({items:[{count:100,uniqueActors:5}]}).items[0].count, undefined);
});

test('teks, nama bidang dan kutipan bebas dibuang rekursif', () => {
  const result = publicData({items:[{text:'Harga kata warga',title:'kutipan rahasia',actorId:actor(1),nested:{message:'kutipan rahasia'},value:1}], '@akun': 'rahasia'});
  assert.deepEqual(result, {items:[{value:1}]});
  assert.doesNotMatch(JSON.stringify(result), /kutipan|akun|actorId/);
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
  for (const item of result.items.slice(1, 4)) assert.equal(item.url,undefined);
  for (const item of result.items.slice(4)) assert.equal(item.url,'https://www.bi.go.id/');
});

test('waktu dibulatkan dan hitungan tetap walau jumlah aktor bertambah', () => {
  assert.equal(publicData({timestamp:'2026-12-21T23:59:59.000Z'}).timestamp, '2026-12-21');
  const before = aggregateEvidence([row(1),row(2),row(3),row(4),row(5)]);
  const after = aggregateEvidence([row(1),row(2),row(3),row(4),row(5),row(6)]);
  assert.deepEqual(publicData(before),publicData(after));
});
