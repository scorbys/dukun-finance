import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicStocks,loadPublicMacro} from '../lib/public-market-runner.js';

const response = (data,status=200) => new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
const symbol = n => String.fromCharCode(...[3,2,1,0].map(i=>65+Math.floor(n/26**i)%26));

test('satu batch saham dibatasi skema, ukuran dan presisi', async () => {
  let calls=0;
  const rows=Array.from({length:1100},(_,n)=>({Code:symbol(n),Last:1200.125,OneDay:.0123456,Volume:1000,Value:900000,LastDate:'2026-12-21',NewSectorName:'Financials',private:'@warga'}));
  const result=await loadPublicStocks({signal:new AbortController().signal,fetchImpl:async()=>{calls++;return response(rows)}});
  assert.equal(calls,1);assert.equal(result.items.length,1100);
  assert.equal(result.items[0].change1d,1.23);assert.doesNotMatch(JSON.stringify(result),/@warga|private/);
  assert.ok(Buffer.byteLength(JSON.stringify(result))<200_000);
});

test('429 tidak dicoba ulang dan abort menghentikan fetch', async () => {
  let calls=0;
  await assert.rejects(loadPublicStocks({signal:new AbortController().signal,fetchImpl:async()=>{calls++;return response({},429)}}));
  assert.equal(calls,1);
  const controller=new AbortController();
  const pending=loadPublicStocks({signal:controller.signal,fetchImpl:async (_url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new Error('batal')),{once:true}))});
  controller.abort();await assert.rejects(pending);
});

test('makro membaca kurasi dan kurs dengan tanggal sumber', async () => {
  const value=await loadPublicMacro({signal:new AbortController().signal,fetchImpl:async()=>response({date:'2026-12-21',rates:{IDR:16000.123}})});
  assert.equal(value.items.find(x=>x.id==='usdidr').value,16000.12);
  assert.equal(value.items.find(x=>x.id==='bi').value,6.25);
});
