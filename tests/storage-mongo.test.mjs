import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient } from 'mongodb';
import { createMongoStorage } from '../lib/storage/index.js';

test('Mongo: penyimpanan dan cache bertahan setelah proses dimulai ulang', { timeout: 120000 }, async t => {
  let server;
  try { server = await MongoMemoryServer.create(); }
  catch { t.skip('MongoDB memory server tidak tersedia'); return; }
  const uri = server.getUri();
  let storage;
  const directory = await mkdtemp(path.join(os.tmpdir(), 'dukun-cache-test-'));
  try {
    storage = await createMongoStorage({ uri, database: 'dukun_finance_test' });
    await storage.update('cache','rate_test',() => ({savedAt:1_800_000_000_000,count:1}));
    const inspector = new MongoClient(uri);
    try {
      await inspector.connect();
      const doc = await inspector.db('dukun_finance_test').collection('cache').findOne({_id:'rate_test'});
      assert.equal(doc.expiresAt.getTime(),1_800_000_000_000 + 86400000);
    } finally { await inspector.close(); }
    await Promise.all(Array.from({length: 20}, () => storage.update('arsip', 'counter', value => (value ?? 0) + 1)));
    assert.equal(await storage.get('arsip', 'counter'), 20);
    await storage.put('arsip', 'a', { type: 'x' });
    await storage.put('arsip', 'b', { type: 'y' });
    assert.deepEqual(await storage.get('arsip', 'a'), { type: 'x' });
    assert.deepEqual(await storage.list('arsip', { type: 'x' }), [{ type: 'x' }]);
    const id = await storage.append('arsip', { type: 'z' });
    assert.equal(await storage.remove('arsip', id), true);
    const cacheModule = pathToFileURL(path.resolve('lib/cache.js')).href;
    const keys = generateKeyPairSync('x25519');
    const keyPath=path.join(directory,'test-private.pem');
    await writeFile(keyPath,keys.privateKey.export({format:'pem',type:'pkcs8'}));
    const env = { EVIDENCE_PUBLIC_KEY:keys.publicKey.export({format:'der',type:'spki'}).toString('base64'), PSEUDONYM_KEY:randomBytes(32).toString('hex'), EVIDENCE_PRIVATE_KEY_PATH:keyPath, PATH: process.env.PATH, MONGODB_URI: uri, MONGODB_DB: 'dukun_finance_test', STORAGE_DRIVER: 'mongo', THREADS_ENABLED: '0' };
    for (let i = 0; i < 2; i++) {
      const source = i === 0 ? 'return 42' : "throw new Error('cache tidak dipakai')";
      const script = `const {cached}=await import(${JSON.stringify(cacheModule)}); const x=await cached('gate:tickers',60000,async()=>{${source}}); process.exit(x===42?0:1);`;
      const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: directory, env, timeout: 10000 });
      assert.equal(result.status, 0);
    }
    assert.equal((await storage.get('cache', 'gate:tickers')).value, 42);
    const stockModule = pathToFileURL(path.resolve('lib/stock-observations.js')).href;
    const stockScript = `const {captureStockObservations,recordedStockCandles}=await import(${JSON.stringify(stockModule)}); const at=Date.parse('2026-12-04T03:00:00Z'); await captureStockObservations([{Code:'TEST',Last:100,LastDate:'2026-12-04'}],at); await captureStockObservations([{Code:'TEST',Last:110,LastDate:'2026-12-04'}],at+1000); const candles=await recordedStockCandles('TEST'); process.exit(candles.length===1&&candles[0].h===110?0:1);`;
    const stockResult = spawnSync(process.execPath, ['--input-type=module', '-e', stockScript], { cwd: directory, env, timeout: 10000 });
    assert.equal(stockResult.status, 0);
    assert.equal((await storage.get('stock_observations', 'TEST'))[0].high, 110);
    const evidenceModule = pathToFileURL(path.resolve('lib/citizen-evidence.js')).href;
    const accountsModule = pathToFileURL(path.resolve('lib/watched-accounts.js')).href;
    const archiveScript = `const e=await import(${JSON.stringify(evidenceModule)}), a=await import(${JSON.stringify(accountsModule)}); await a.mutateAccountsAsync({action:'save',account:'contoh'}); await e.mutateEvidenceAsync({action:'save',date:'2026-01-01',account:'contoh',text:'beras Rp12000/kg',commodity:'beras'}); const ok=(await a.readAccountsAsync()).length===1&&(await e.readEvidenceAsync()).length===1; process.exit(ok?0:1);`;
    const archiveResult = spawnSync(process.execPath, ['--input-type=module', '-e', archiveScript], { cwd: directory, env, timeout: 10000 });
    assert.equal(archiveResult.status, 0);
    assert.equal((await storage.list('citizen_evidence')).length, 1);
    await assert.rejects(storage.get('watched_accounts','snapshot'));
    assert.equal(JSON.stringify(await storage.list('citizen_evidence')).includes('contoh'),false);
  } finally { await storage?.close(); await server.stop(); await rm(directory, { recursive: true, force: true }); }
});

test('Mongo: nama database di luar daftar ditolak sebelum koneksi', async () => {
  await assert.rejects(createMongoStorage({ uri: ['mongodb:', '//127.0.0.1:1'].join(''), database: 'database_lain' }), /Nama database tidak diizinkan/);
});
