// Uji sintetis pada satu koleksi sementara, hanya di database uji yang diizinkan.
import '../lib/env.js';
import { MongoClient } from 'mongodb';
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { createMongoStorage } from '../lib/storage/index.js';
import { sealEvidence, openEvidence } from '../lib/evidence-crypto.js';
const name=`test_${randomBytes(8).toString('hex')}_citizen_evidence`;
const key=generateKeyPairSync('x25519');
const row={id:randomUUID(),account:'@synthetic_privacy_test',text:'kutipan sintetis privat',url:'https://x.com/synthetic_privacy_test/status/12',date:'2026-12-20',commodity:'beras',platform:'X',region:'Jawa Barat',verification:'Belum dicek'};
const sealed=sealEvidence(row,{publicKey:key.publicKey.export({format:'der',type:'spki'}).toString('base64'),pseudonymKey:'test-only-pseudonym-key'});
let storage,client;
try {
  storage=await createMongoStorage({database:'dukun_finance_test'});
  await storage.put(name,sealed.id,sealed);
  client=new MongoClient(process.env.MONGODB_URI); await client.connect();
  const dump=JSON.stringify(await client.db('dukun_finance_test').collection(name).find({}).toArray());
  if ([row.account,row.text,row.url].some(value=>dump.includes(value))) throw new Error('Data mentah terdeteksi');
  if(openEvidence(await storage.get(name,sealed.id),{privateKey:key.privateKey.export({format:'pem',type:'pkcs8'})}).text!==row.text) throw new Error('Pembukaan segel gagal');
  let denied=false; try { await storage.put(name,row.id,row); } catch { denied=true; }
  if(!denied) throw new Error('Dokumen mentah tidak ditolak');
  denied=false; try { await storage.put('test_privacy_watched_accounts','snapshot',[]); } catch { denied=true; }
  if(!denied) throw new Error('Koleksi privat tidak ditolak');
  console.log('Uji Mongo sintetis: penyegelan, pembukaan, dan penolakan data mentah lulus.');
} catch { console.error('Uji Mongo sintetis gagal.'); process.exitCode=1; }
finally {
  try { if(client) await client.db('dukun_finance_test').collection(name).drop(); }
  catch { console.error('Koleksi uji belum dapat dibersihkan.'); process.exitCode=1; }
  await client?.close(); await storage?.close();
}
