// Inventaris dan pemindahan data lokal. Tidak mencetak isi arsip maupun kredensial.
import '../lib/env.js';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createMongoStorage } from '../lib/storage/index.js';
import { sealEvidence } from '../lib/evidence-crypto.js';

const args = process.argv.slice(2);
const mode = args.includes('--write') ? 'write' : 'dry-run';
// Penulisan produksi tetap ditahan sampai audit sumber historis selesai.
if (mode === 'write' && process.env.MONGODB_DB !== 'dukun_finance_test') {
  console.error('Penulisan migrasi hanya tersedia untuk database uji selama audit privasi.');
  process.exit(1);
}
if (args.some(arg => !['--write', '--dry-run'].includes(arg)) || (args.includes('--write') && args.includes('--dry-run'))) {
  console.error('Gunakan --dry-run atau --write.'); process.exit(1);
}
const files = [
  ['data/projection-report.json','projection_report','snapshot'],
  ['data/scenario-forecasts.json','scenario_forecasts','snapshot'],
  ['.cache/scheduler-status.json','scheduler_status','snapshot'],
  ['.cache/jisdor-history.json','jisdor_history','snapshot'],
  ['.cache/ihsg-intraday.json','ihsg_intraday','snapshot'],
];
const prefix = process.env.MIGRATION_COLLECTION_PREFIX || '';
if (prefix && (process.env.MONGODB_DB !== 'dukun_finance_test' || !/^test_[a-z0-9_]+_$/.test(prefix))) { console.error('Prefix uji tidak valid.'); process.exit(1); }
let present=0, count=0, invalid=0;
const operations=[];
async function read(file) {
  try { const value=JSON.parse(await readFile(file,'utf8')); present++; return value; }
  catch(error) { if(error.code!=='ENOENT') invalid++; return null; }
}
function add(collection,id,value) { if(typeof id!=='string' || !id || ['__proto__','prototype','constructor'].includes(id)) { invalid++; return; } operations.push({collection,id,value}); count++; }
const evidence = await read('data/citizen-evidence.json');
if (evidence !== null && !Array.isArray(evidence)) invalid++;
if (Array.isArray(evidence)) {
  if (mode === 'write') {
    try { for (const row of evidence) { const sealed = sealEvidence(row); add('citizen_evidence', sealed.id, sealed); } }
    catch { invalid++; }
  } else { count += evidence.length; console.log(`Bukti warga: ${evidence.length} dokumen akan disegel sebelum migrasi.`); }
}
for (const [file,collection,id] of files) { const value=await read(file); if(value!==null)add(collection,id,value); }
for(const [file,collection] of [['data/news-index.json','news_index'],['.cache/stock-observed.json','stock_observations']]) {
  const value=await read(file);
  if(value!==null) { if(!value || typeof value!=='object' || Array.isArray(value)) invalid++; else for(const [id,item] of Object.entries(value)) add(collection,id,item); }
}
// Radar dan cache sosial lama dikecualikan: skemanya belum menjamin agregasi aman.
for(const [directory,collection,pattern] of [['.cache/news-items','news_items',/^[a-f0-9]{20}\.json$/],['.cache/food-history','food_history',/^[a-f0-9]{64}\.json$/],['.cache/idx-history','idx_history',/^[A-Z0-9]{1,12}\.json$/]]) {
  let names=[]; try {names=await readdir(directory)} catch(error){if(error.code!=='ENOENT')invalid++}
  for(const name of names.filter(name=>pattern.test(name))) {
    const value=await read(path.join(directory,name)); if(value===null)continue;
    const id=collection==='cache'?value?.key:collection==='news_items'?name.slice(0,20):name.slice(0,-5);
    add(collection,id,value);
  }
}
console.log(`${mode}: ${present} berkas terbaca, ${count} dokumen siap di-upsert, ${invalid} sumber atau ID tidak valid.`);
console.log('Cache radar dan sosial historis dikecualikan selama audit privasi.');
if(invalid) { console.error('Dibatalkan sebelum koneksi atau penulisan.'); process.exitCode=1; }
else if(mode==='dry-run') console.log('Tidak ada koneksi atau penulisan. Tidak ada data yang diubah.');
else {
  let storage;
  try {
    storage=await createMongoStorage();
    for(const {collection,id,value} of operations) {
      if (collection === 'watched_accounts') throw new Error('Koleksi privat dilarang');
      if (collection === 'citizen_evidence' && await storage.get(prefix + collection,id)) continue;
      await storage.put(prefix + collection,id,value);
    }
    console.log(`${count} dokumen selesai di-upsert.`);
  } catch { console.error('Migrasi gagal; sebagian upsert mungkin sudah tersimpan. Jalankan kembali setelah memeriksa konfigurasi.'); process.exitCode=1; }
  finally { if(storage) await storage.close(); }
}
