// Hanya hitungan dan hasil pemindaian ditampilkan; isi dokumen tetap lokal.
import '../lib/env.js';
import { readFile } from 'node:fs/promises';
import { MongoClient } from 'mongodb';
import { isSafeSealedEvidence } from '../lib/evidence-crypto.js';
import { countPrivateMatches, privateMarkers } from './migration-privacy.js';

if (process.env.MONGODB_DB !== 'dukun_finance' || !process.env.MONGODB_URI) {
  console.error('Verifikasi memerlukan database produksi yang diizinkan.'); process.exit(1);
}
const collections = ['cache','news_items','news_index','stock_observations','idx_history','ihsg_intraday','jisdor_history','food_history','social_daily','issue_radar','scheduler_status','projection_report','scenario_forecasts','citizen_evidence','watched_accounts','_meta'];
let client;
try {
  let rows = [];
  try { rows = JSON.parse(await readFile('data/citizen-evidence.json','utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const markers = privateMarkers(rows);
  client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db('dukun_finance');
  let matches = 0, invalidEvidence = 0, watched = 0;
  for (const name of collections) {
    const exists = (await db.listCollections({name},{nameOnly:true}).toArray()).length > 0;
    let count = 0;
    if (exists) for await (const doc of db.collection(name).find({})) {
      count++;
      matches += countPrivateMatches(doc, markers);
      if (name === 'citizen_evidence' && !isSafeSealedEvidence(doc.value)) invalidEvidence++;
    }
    if (name === 'watched_accounts') watched = count;
    console.log(`${name}: ${count}`);
  }
  console.log(`Kecocokan penanda privat: ${matches}; bukti tidak sesuai skema: ${invalidEvidence}; akun pantauan: ${watched}.`);
  if (matches || invalidEvidence || watched) process.exitCode = 1;
} catch { console.error('Verifikasi migrasi gagal.'); process.exitCode = 1; }
finally { await client?.close(); }
