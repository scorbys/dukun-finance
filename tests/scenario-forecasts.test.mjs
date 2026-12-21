import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createScenarioStore, evaluateIndicators } from '../lib/scenario-forecasts.js';
import { danantaraIndexReturn } from '../lib/scenario-criteria.js';

const steps = ['pemain','insentif','jebakan_komitmen','analogi_sejarah','skenario','tanda'].map(kind=>({kind,text:'Penjelasan'}));
const sample = () => ({topicId:'uji',title:'Contoh',analyst:'Analis',dueAt:'2030-01-02T00:00:00Z',outcomeScope:'Tepat satu hasil untuk seluruh kemungkinan',countries:[{id:'360',name:'Indonesia',role:'fokus'},{id:'840',name:'AS',role:'pemain'}],flows:[{from:'360',to:'840',kind:'tekanan',label:'contoh'}],steps,outcomes:[{id:'a',label:'A',criteria:'A terjadi',probability:0.7},{id:'b',label:'B',criteria:'A tidak terjadi',probability:0.3}],indicators:[{id:'x',label:'Tanda',metric:'x',operator:'gte',threshold:10,maxAgeMs:86400000}]});
test('snapshot tersimpan, validasi dan Brier setelah jatuh tempo',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'scenario-')); let time=Date.parse('2030-01-01T00:00:00Z'); const file=path.join(dir,'data.json'); const store=createScenarioStore(file,{now:()=>time});
 try {
  await assert.rejects(store.create({...sample(),outcomes:[{...sample().outcomes[0],probability:0.2},sample().outcomes[1]]}),/total peluang/);
  const [a,b]=await Promise.all([store.create(sample()),store.create(sample())]);
  assert.equal((await createScenarioStore(file).list()).items.length,2);
  await assert.rejects(store.resolve({id:a.id}),/belum jatuh tempo/);
  assert.equal((await store.list()).items[0].assessmentStatus,'belum jatuh tempo');
  time=Date.parse('2030-01-03T00:00:00Z');
  assert.match((await store.list()).items[0].assessmentStatus,/tidak dapat dinilai/);
  await assert.rejects(store.resolve({id:a.id,outcomeId:'a',observedAt:'2030-01-02T00:00:00Z',source:'bad',note:'Bukti'}),/URL/);
  const resolved=await store.resolve({id:a.id,outcomeId:'a',observedAt:'2030-01-02T00:00:00Z',source:'https://example.org/data',note:'Hasil teramati'});
  assert.ok(Math.abs(resolved.result.brier-0.18)<1e-12);
  await assert.rejects(store.resolve({id:a.id}),/sudah dinilai/);
  const report=await store.list(); assert.equal(report.report.scored,1); assert.equal(report.report.pending,1); assert.equal(report.items.find(x=>x.id===b.id).result,null);
 } finally { await rm(dir,{recursive:true,force:true}); }
});
test('tanda hanya dinilai dari pengamatan segar dan bersumber',()=>{
 const indicators=sample().indicators; const now=Date.parse('2030-01-02T00:00:00Z');
 assert.equal(evaluateIndicators(indicators,{},now)[0].met,null);
 assert.equal(evaluateIndicators(indicators,{x:{value:12,observedAt:'2029-12-01T00:00:00Z',source:'https://example.org'}},now)[0].met,null);
 assert.equal(evaluateIndicators(indicators,{x:{value:12,observedAt:'2030-01-01T12:00:00Z',source:'https://example.org'}},now)[0].met,true);
 assert.equal(evaluateIndicators(indicators,{x:{value:9,observedAt:'2030-01-01T12:00:00Z',source:'https://example.org'}},now)[0].met,false);
});
test('YTD memakai penutupan akhir tahun sebelumnya', async()=>{
 const {ihsgYtd}=await import('../lib/scenario-observations.js');
 const point=(date,close)=>({t:Date.parse(`${date}T00:00:00+07:00`),close});
 assert.equal(ihsgYtd({points:[point('2025-12-30',100),point('2026-12-04',70)],source:'Pasardana'}).value,-30.000000000000004);
 assert.equal(ihsgYtd({points:[point('2026-01-02',100),point('2026-12-04',70)]}),null);
});
test('tanda manual wajib disertai sumber dan ramalan mockup tidak dapat dinilai',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'scenario-manual-')); let now=Date.parse('2030-01-01T00:00:00Z'); const store=createScenarioStore(path.join(dir,'a.json'),{now:()=>now});
 try { const row=await store.create({...sample(),scoreable:false,scoreabilityNote:'Hasil tumpang tindih',indicators:[{id:'manual',label:'Tanda manual',kind:'manual'}]}); await assert.rejects(store.observe({id:row.id,indicatorId:'manual',met:true,observedAt:'2030-01-01T00:00:00Z',source:'',note:'Bukti'}),/URL/); await store.observe({id:row.id,indicatorId:'manual',met:true,observedAt:'2030-01-01T00:00:00+00:00',source:'https://example.org',note:'Bukti'}); assert.equal((await store.list()).items[0].manualObservations.manual.met,true); now=Date.parse('2031-01-01T00:00:00Z'); await assert.rejects(store.resolve({id:row.id}),/belum dapat dinilai/); } finally {await rm(dir,{recursive:true,force:true});}
});
test('ambang Rupiah memakai maksimum dan minimum harian serta cakupan dinyatakan lengkap',async()=>{
 const {evaluateNumeric}=await import('../lib/scenario-criteria.js');
 const daily=(...values)=>values.map((value,i)=>({date:`2027-06-${String(i+1).padStart(2,'0')}`,value}));
 const evidence=(...values)=>({complete:true,coverageStart:'2026-12-01',coverageEnd:'2027-06-30',daily:daily(...values),publishedDates:daily(...values).map(x=>x.date)});
 assert.equal(evaluateNumeric('rupiah',evidence(18000,19000)).outcomeId,'a');
 assert.equal(evaluateNumeric('rupiah',evidence(17999,19001)).outcomeId,'b');
 assert.equal(evaluateNumeric('rupiah',evidence(17999,19000)).outcomeId,'c');
 assert.equal(evaluateNumeric('rupiah',{daily:daily(18000)}),null);
 const incomplete=evidence(18000,19000); incomplete.publishedDates.push('2027-06-03'); assert.equal(evaluateNumeric('rupiah',incomplete),null);
});
test('Pangan membandingkan rata-rata periode kelima komoditas dan menguji batas',async()=>{
 const {evaluateNumeric}=await import('../lib/scenario-criteria.js');
 const prices=()=>Object.fromEntries(['kedelai','terigu','cabai','telur','beras'].map(n=>[n,{dec03to15_2026:100,mar2027:100}]));
 let monthly=prices(); assert.equal(evaluateNumeric('pangan',{complete:true,monthly}).outcomeId,'c');
 monthly=prices(); monthly.cabai.mar2027=125; assert.equal(evaluateNumeric('pangan',{complete:true,monthly}).outcomeId,'b');
 monthly=prices(); monthly.kedelai.mar2027=110; assert.equal(evaluateNumeric('pangan',{complete:true,monthly}).outcomeId,'b');
 monthly=prices(); monthly.beras.mar2027=103; assert.equal(evaluateNumeric('pangan',{complete:true,monthly}).outcomeId,'a');
 delete monthly.telur; assert.equal(evaluateNumeric('pangan',{complete:true,monthly}),null);
 const legacy=Object.fromEntries(['kedelai','terigu','cabai','telur','beras'].map(n=>[n,{nov2026:100,mar2027:100}])); assert.equal(evaluateNumeric('pangan',{complete:true,monthly:legacy}),null);
});
test('Brier pangan memakai hasil terhitung, dan tidak mengubah peluang snapshot',async()=>{
 const {criteria}=await import('../lib/scenario-criteria.js'); const dir=await mkdtemp(path.join(os.tmpdir(),'scenario-score-')); let now=Date.parse('2030-01-01T00:00:00Z'); const store=createScenarioStore(path.join(dir,'a.json'),{now:()=>now});
 try { const row=await store.create({...sample(),topicId:'pangan'}); await store.attachCriteria('pangan',criteria.pangan); now=Date.parse('2030-01-03T00:00:00Z'); const monthly=Object.fromEntries(['kedelai','terigu','cabai','telur','beras'].map(n=>[n,{dec03to15_2026:100,mar2027:100}])); monthly.cabai.mar2027=125; const input={id:row.id,outcomeId:'a',observedAt:'2030-01-02T00:00:00Z',source:'https://badanpangan.go.id/',note:'Rata-rata bulanan',evidence:{complete:true,monthly}}; await assert.rejects(store.resolve(input),/tidak sesuai/); const result=await store.resolve({...input,outcomeId:'b'}); assert.equal(result.outcomes[0].probability,.7); assert.ok(Math.abs(result.result.brier-.98)<1e-12); } finally {await rm(dir,{recursive:true,force:true});}
});
test('indeks Danantara memakai tujuh bobot kapitalisasi awal dan harga akhir', () => {
  const symbols=['BBRI','BMRI','TLKM','SMGR','BBNI','BBTN','MTEL'];
  const stocks=Object.fromEntries(symbols.map((s,i)=>[s,{start:100,end:i===0?80:100,marketCap:i===0?400:100}]));
  const result=danantaraIndexReturn({complete:true,stocks,ihsgStart:100,ihsgEnd:110});
  assert.ok(Math.abs(result.groupReturnPct+8)<1e-9);
  assert.ok(Math.abs(result.relativePercentagePoints+18)<1e-9);
  assert.equal(result.thresholdMet,true);
  const boundary=Object.fromEntries(symbols.map(s=>[s,{start:100,end:85,marketCap:100}]));
  assert.equal(danantaraIndexReturn({complete:true,stocks:boundary,ihsgStart:100,ihsgEnd:100}).thresholdMet,true);
  boundary.BBRI.end=86;
  assert.equal(danantaraIndexReturn({complete:true,stocks:boundary,ihsgStart:100,ihsgEnd:100}).thresholdMet,false);
  assert.equal(danantaraIndexReturn({stocks,ihsgStart:100,ihsgEnd:110}),null);
  delete stocks.MTEL;
  assert.equal(danantaraIndexReturn({complete:true,stocks,ihsgStart:100,ihsgEnd:110}),null);
});
test('skenario AS–China: seluruh kombinasi saling lepas dan Brier memakai hasil terhitung', async()=>{
 const {criteria,evaluateNumeric}=await import('../lib/scenario-criteria.js');
 for(let mask=0;mask<16;mask++) {
  const evidence={complete:true,natunaAgreement:!!(mask&1),chinaRareEarthInvestment:!!(mask&2),artInForce:!!(mask&4),usCriticalMineralsAgreement:!!(mask&8)};
  const china=evidence.natunaAgreement||evidence.chinaRareEarthInvestment, us=evidence.artInForce&&evidence.usCriticalMineralsAgreement;
  assert.equal(evaluateNumeric('asch',evidence).outcomeId,china===us?'a':china?'b':'c');
 }
 assert.equal(evaluateNumeric('asch',{complete:true,natunaAgreement:false}),null);
 const dir=await mkdtemp(path.join(os.tmpdir(),'scenario-asch-')); let now=Date.parse('2030-01-01T00:00:00Z'); const store=createScenarioStore(path.join(dir,'a.json'),{now:()=>now});
 try {
  const row=await store.create({...sample(),topicId:'asch',outcomes:[{id:'a',label:'A',criteria:'A',probability:.5},{id:'b',label:'B',criteria:'B',probability:.3},{id:'c',label:'C',criteria:'C',probability:.2}]});
  await store.attachCriteria('asch',criteria.asch); now=Date.parse('2030-01-03T00:00:00Z');
  const input={id:row.id,outcomeId:'b',observedAt:'2030-01-02T00:00:00Z',source:'https://example.org/',note:'Dokumen terverifikasi',evidence:{complete:true,natunaAgreement:true,chinaRareEarthInvestment:false,artInForce:true,usCriticalMineralsAgreement:true}};
  await assert.rejects(store.resolve(input),/tidak sesuai/);
  const result=await store.resolve({...input,outcomeId:'a'});
  assert.ok(Math.abs(result.result.brier-.38)<1e-12);
 } finally {await rm(dir,{recursive:true,force:true});}
});
