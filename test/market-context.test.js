import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sectorPerformance, ihsgContext } from '../lib/market-context.js';
test('sektor menggunakan kapitalisasi dengan penyebut terpisah bagi setiap periode', () => {
 const [s] = sectorPerformance([{Code:'A',NewSectorName:'Bank',Capitalization:100,OneDay:.1,OneMonth:.2,Ytd:null},{Code:'B',NewSectorName:'Bank',Capitalization:300,OneDay:-.1,OneMonth:null,Ytd:.1},{Code:'C',NewSectorName:'Bank',Capitalization:0,OneDay:1}]);
 assert.equal(s.count,2); assert.ok(Math.abs(s.day+5)<1e-10); assert.equal(s.month,20); assert.equal(s.ytd,10);
});
test('konteks IHSG tidak mengaku tersedia 52 minggu tanpa riwayat cukup', () => {
 const t=Date.parse('2026-11-20T00:00:00Z'), x=ihsgContext({points:[{t:t-10*86400000,close:100},{t,close:110}],source:'uji'});
 assert.equal(x.high52,null); assert.equal(x.ytd,null); assert.equal(x.drawdown,null);
});
test('konteks IHSG menghitung YTD dan jarak dari puncak penutupan', () => {
 const point=(date,close)=>({t:Date.parse(date+'T00:00:00Z'),close});
 const x=ihsgContext({points:[point('2025-11-20',100),point('2025-12-31',120),point('2026-04-01',150),point('2026-11-20',135)]});
 assert.equal(x.ytd,12.5); assert.equal(x.high52,150); assert.ok(Math.abs(x.drawdown+10)<1e-10);
});
