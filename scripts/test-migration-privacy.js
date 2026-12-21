// Migrasi sintetis hanya menulis koleksi berawalan uji di database uji.
import '../lib/env.js';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes, randomUUID, generateKeyPairSync } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';
const prefix=`test_${randomBytes(8).toString('hex')}_`, name=prefix+'citizen_evidence';
const dir=await mkdtemp(path.join(tmpdir(),'dukun-migration-'));
const keys=generateKeyPairSync('x25519');
const row={id:randomUUID(),account:'@synthetic_migrate',text:'kutipan uji sintetis',url:'https://x.com/synthetic_migrate/status/1',date:'2026-12-20',commodity:'beras',platform:'X'};
let client;
try {
  await mkdir(path.join(dir,'data'));
  await writeFile(path.join(dir,'data','citizen-evidence.json'),JSON.stringify([row]));
  await writeFile(path.join(dir,'data','watched-accounts.json'),JSON.stringify([{account:'@synthetic_watch'}]));
  const env={...process.env,MONGODB_DB:'dukun_finance_test',MIGRATION_COLLECTION_PREFIX:prefix,EVIDENCE_PUBLIC_KEY:keys.publicKey.export({format:'der',type:'spki'}).toString('base64'),PSEUDONYM_KEY:randomBytes(32).toString('hex')};
  const script=fileURLToPath(new URL('./migrate-to-mongo.js',import.meta.url));
  for(let i=0;i<2;i++) { const p=spawnSync(process.execPath,[script,'--write'],{cwd:dir,env,timeout:60000}); if(p.status!==0) throw new Error('Migrasi uji gagal'); }
  client=new MongoClient(process.env.MONGODB_URI); await client.connect();
  const collection=client.db('dukun_finance_test').collection(name);
  const docs=await collection.find({}).toArray();
  if(docs.length!==1 || [row.account,row.text,row.url,'synthetic_watch'].some(secret=>JSON.stringify(docs).includes(secret))) throw new Error('Privasi migrasi gagal');
  if((await client.db('dukun_finance_test').listCollections({name:prefix+'watched_accounts'}).toArray()).length) throw new Error('Akun pantauan tidak boleh dimigrasi');
  console.log('Uji migrasi sintetis dua kali: idempoten, tersegel, dan tanpa akun pantauan.');
} catch { console.error('Uji migrasi sintetis gagal.'); process.exitCode=1; }
finally {
  try { if(client) await client.db('dukun_finance_test').collection(name).drop(); }
  catch { console.error('Pembersihan koleksi uji gagal.'); process.exitCode=1; }
  await client?.close(); await rm(dir,{recursive:true,force:true});
}
