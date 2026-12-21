// Siapkan indeks Mongo tanpa menghapus koleksi atau membaca isi dokumen.
import '../lib/env.js';
import { MongoClient } from 'mongodb';
const database = process.env.MONGODB_DB || 'dukun_finance';
if (!['dukun_finance','dukun_finance_test'].includes(database)) throw new Error('Nama database tidak diizinkan');
if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI belum diatur');
const client = new MongoClient(process.env.MONGODB_URI);
const names = ['cache','news_items','news_index','stock_observations','idx_history','ihsg_intraday','jisdor_history','food_history','social_daily','issue_radar','scheduler_status','projection_report','scenario_forecasts','citizen_evidence'];
try {
  await client.connect();
  const db = client.db(database);
  for (const name of names) {
    try { await db.createCollection(name); } catch (error) { if (error.code !== 48) throw error; }
  }
  await db.collection('cache').createIndex({expiresAt:1},{expireAfterSeconds:0,name:'cache_expiry'});
  console.log('Koleksi dan indeks siap.');
} catch { console.error('Inisialisasi Mongo gagal.'); process.exitCode=1; }
finally { await client.close(); }
