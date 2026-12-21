import fs from 'node:fs/promises';
import vm from 'node:vm';
import { createScenarioStore } from '../lib/scenario-forecasts.js';
import { criteria } from '../lib/scenario-criteria.js';
const source=await fs.readFile('report/design/redesign/assets/scenarios.js','utf8');
const sandbox={window:{}}; vm.runInNewContext(source,sandbox,{timeout:1000});
const store=createScenarioStore('data/scenario-forecasts.json');
const mapSteps={'Pemain':'pemain','Insentif':'insentif','Jebakan komitmen':'jebakan_komitmen','Analogi sejarah':'analogi_sejarah','Skenario':'skenario','Tanda yang dipantau':'tanda'};
const due={rupiah:'2027-07-01T00:00:00+07:00',lcs:'2028-01-01T00:00:00+07:00',pangan:'2027-04-01T00:00:00+07:00',ltj:'2028-01-01T00:00:00+07:00'};
const signs={rupiah:['JISDOR di atas 19.000','Cadangan devisa di bawah US$140 miliar','Yield SBN 10 tahun di atas 9%','MSCI menurunkan status pasar Indonesia','Selisih JISDOR vs ECB di atas 1%'],lcs:['Perjanjian joint development dengan wilayah spesifik','Insiden kapal penjaga pantai China di Natuna Utara','Protes nelayan atau laporan Bakamla','Latihan militer AS–Filipina dekat Spratly'],pangan:['Kedelai impor di atas Rp12.000/kg','Cabai rawit merah di atas Rp80.000/kg','Mogok perajin tahu-tempe berulang','Tapioka Cianjur di atas Rp15.000/kg'],ltj:['Lokasi, kadar dan tonase diumumkan','Larangan ekspor LTJ diterbitkan','Perubahan kontrol ekspor China','Kesepakatan investasi pengolahan LTJ']};
for(const id of ['rupiah','lcs','pangan','ltj']) {
 const existing=(await store.list()).items;
 if(existing.some(x=>x.topicId===id)) continue;
 const draft=sandbox.window.SCENARIOS.find(x=>x.id===id);
 const countries=Object.entries(draft.countries).map(([id,[name,role]])=>({id,name,role:role==='pusat'?'fokus':role}));
 const flows=draft.flows.map(([from,to,label,kind])=>({from:String(from),to:String(to),label,kind:kind==='dukung'?'dukungan':kind}));
 const row=await store.create({topicId:id,title:draft.title,analyst:'Dukun · penilaian mockup 9 Desember 2026',dueAt:due[id],countries,flows,steps:draft.steps.map(s=>({kind:mapSteps[s.k],text:s.t})),outcomes:draft.outcomes.map(([label,percentage],i)=>({id:'abcd'[i],label,probability:percentage/100,criteria:criteria[id].cases['abcd'[i]]})),outcomeScope:'Kriteria penyelesaian 9 Desember 2026; prioritas sesuai definisi.',indicators:signs[id].map((label,i)=>id==='rupiah' && i===0 ? {id:'jisdor',label,metric:'jisdor',operator:'gt',threshold:19000,maxAgeMs:7*86400000}:{id:`manual-${i}`,label,kind:'manual'})});
 console.log(id,row.id,row.createdAt);
}
for(const [id,definition] of Object.entries(criteria)) console.log('kriteria',id,await store.attachCriteria(id,definition));
