import { test } from 'node:test';
import assert from 'node:assert/strict';
import { governmentCommodities, parseCpo } from '../lib/government-commodities.js';
test('acuan kedaluwarsa tetap tersedia dengan label menunggu periode baru',()=>{
 const rows=governmentCommodities(new Date('2026-12-14T17:00:00Z'));
 assert.equal(rows.find(x=>x.symbol==='CPO-REF').stale,false);
 assert.equal(rows.find(x=>x.symbol==='NIKEL-HMA').stale,true);
 assert.match(rows.find(x=>x.symbol==='BATUBARA-HBA').periodLabel,/menunggu periode baru/);
});
test('CPO hanya diterima dari teks dengan periode bulanan dan nilai jelas',()=>{
 const text='Harga Referensi komoditas minyak kelapa sawit (CPO) untuk periode 1–31 Desember 2026 sebesar USD 951,18 per metrik ton';
 assert.equal(parseCpo(text,'https://www.kemendag.go.id/x').price,951.18);
 assert.equal(parseCpo(text.replace('31','14'),'https://www.kemendag.go.id/x'),null);
});
