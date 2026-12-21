import { test } from 'node:test';
import assert from 'node:assert/strict';
import { marketCorrelation } from '../lib/social-market.js';

test('korelasi menunggu 30 pasangan dan mengabaikan data konstan', () => {
  const points=Array.from({length:31},(_,i)=>({t:Date.UTC(2026,0,1+i),close:100+i}));
  const rows=points.slice(0,29).map(p=>({day:new Date(p.t).toISOString().slice(0,10),count:1,sentiment:null}));
  assert.deepEqual(marketCorrelation(rows,points),[]);
  assert.deepEqual(marketCorrelation([...rows,...points.slice(29).map(p=>({day:new Date(p.t).toISOString().slice(0,10),count:1,sentiment:null}))],points),[]);
});
test('hasil hanya memuat hubungan signifikan dengan koreksi dan lag sesuai data sintetis', () => {
  const rows=[],points=[]; let price=100;
  for(let i=0;i<70;i++) { const t=Date.UTC(2026,0,1+i), count=(i*i*17+i*13)%79; price*=1+(count-39)/10000; points.push({t,close:price}); rows.push({day:new Date(t).toISOString().slice(0,10),count,sentiment:null}); }
  const found=marketCorrelation(rows,points), direct=found.find(x=>x.metric==='count'&&x.lag===0);
  assert.ok(direct); assert.ok(direct.correlation>.99); assert.ok(direct.pAdjusted<.05); assert.ok(direct.n>=30);
});
