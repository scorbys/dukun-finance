// Storage generik. Pemanggil harus menunggu setiap operasi sebelum menggunakannya.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { isSafeSealedEvidence } from '../evidence-crypto.js';

const valid = value => typeof value === 'string' && /^[a-zA-Z0-9_-]+$/.test(value);
const checkCollection = value => { if (!valid(value)) throw new Error('Nama koleksi tidak valid'); };
const checkId = value => { if (typeof value !== 'string' || !value || ['__proto__', 'prototype', 'constructor'].includes(value)) throw new Error('ID tidak valid'); };
const matches = (value, query) => Object.entries(query).every(([key, expected]) => value?.[key] === expected);

export function createFileStorage({ directory = path.resolve('.cache/storage') } = {}) {
  const queues = new Map();
  const file = collection => { checkCollection(collection); return path.join(directory, `${collection}.json`); };
  async function read(collection) {
    try { return JSON.parse(await fs.readFile(file(collection), 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
  }
  function update(collection, fn) {
    const previous = queues.get(collection) || Promise.resolve();
    const next = previous.catch(() => {}).then(async () => {
      const data = await read(collection);
      const result = fn(data);
      await fs.mkdir(directory, { recursive: true });
      const target = file(collection), tmp = `${target}.${randomUUID()}.tmp`;
      try { await fs.writeFile(tmp, JSON.stringify(data), { mode: 0o600 }); await fs.rename(tmp, target); }
      finally { await fs.rm(tmp, { force: true }); }
      return result;
    });
    queues.set(collection, next);
    return next.finally(() => { if (queues.get(collection) === next) queues.delete(collection); });
  }
  return {
    async get(collection, id) { checkId(id); await queues.get(collection); const data = await read(collection); return Object.hasOwn(data, id) ? data[id] : null; },
    async put(collection, id, value) { checkId(id); return update(collection, data => { data[id] = value; return value; }); },
    async update(collection, id, transform) { checkId(id); return update(collection, data => { const value = transform(Object.hasOwn(data, id) ? data[id] : null); if (value === undefined || value instanceof Promise) throw new Error('Transformasi harus sinkron dan mengembalikan nilai'); data[id] = value; return value; }); },
    async list(collection, query = {}) { await queues.get(collection); return Object.values(await read(collection)).filter(value => matches(value, query)); },
    async remove(collection, id) { checkId(id); return update(collection, data => { const found = Object.hasOwn(data, id); delete data[id]; return found; }); },
    async append(collection, value) { const id = randomUUID(); await this.put(collection, id, value); return id; },
    async close() {},
  };
}

// Operasi tunggal ini tidak membaca atau mencatat isi arsip.
export async function purgeMongoExpiredEvidence(db, { now = Date.now(), signal, maxTimeMS = 5000 } = {}) {
  if (!Number.isFinite(now) || !Number.isFinite(new Date(now).getTime())) throw new Error('Waktu retensi tidak valid');
  if (!Number.isInteger(maxTimeMS) || maxTimeMS < 1 || maxTimeMS > 15000) throw new Error('Batas waktu retensi tidak valid');
  signal?.throwIfAborted();
  // Db.command mendukung AbortSignal; Collection.updateMany pada driver ini tidak.
  const result = await db.command({
    update: 'citizen_evidence',
    updates: [{ q: { 'value.sealed': { $exists: true }, 'value.sealedExpiresAt': { $lte: new Date(now) } },
      u: { $unset: { 'value.sealed': '' }, $set: { _revision: randomUUID() } }, multi: true }],
    maxTimeMS,
  }, { signal });
  if (result.ok !== 1 || result.writeErrors?.length || result.writeConcernError) throw new Error('Pembersihan retensi gagal');
  return result.nModified ?? 0;
}

// Transformasi update harus murni: konflik Mongo dapat menjalankannya ulang.
export async function createMongoStorage({ uri = process.env.MONGODB_URI, database = process.env.MONGODB_DB || 'dukun_finance' } = {}) {
  if (!['dukun_finance', 'dukun_finance_test'].includes(database)) throw new Error('Nama database tidak diizinkan');
  if (!uri) throw new Error('MONGODB_URI belum diatur');
  const { MongoClient } = await import('mongodb');
  const client = new MongoClient(uri);
  try { await client.connect(); } catch (error) { await client.close().catch(() => {}); throw error; }
  const db = client.db(database);
  const col = name => { checkCollection(name); if (/(?:^|_)watched_accounts$/.test(name)) throw new Error('Koleksi privat dilarang'); return db.collection(name); };
  const checkValue = (collection, id, value) => {
    if (/(?:^|_)citizen_evidence$/.test(collection)) {
      if (!isSafeSealedEvidence(value) || value.id !== id) throw new Error('Bukti harus disegel');
    }
  };
  const expiry = (collection, id, value) => collection === 'cache' && Number.isFinite(value?.savedAt)
    ? {expiresAt:new Date(value.savedAt + (id.startsWith('rate_') ? 86400000 : 90 * 86400000))} : {};
  return {
    async get(collection, id) { checkId(id); return (await col(collection).findOne({ _id: id }))?.value ?? null; },
    async put(collection, id, value) {
      checkId(id); checkValue(collection, id, value);
      // Jangan hidupkan kembali segel yang telah dibersihkan oleh proses retensi.
      const evidence = /(?:^|_)citizen_evidence$/.test(collection);
      if (evidence && value.sealed && new Date(value.sealedExpiresAt).getTime() <= Date.now()) throw new Error('Segel telah kedaluwarsa');
      const filter = evidence ? { _id: id, 'value.sealed': { $exists: true } } : { _id: id };
      await col(collection).updateOne(filter, { $set: { value, _revision: randomUUID(), ...expiry(collection,id,value) } }, { upsert: true });
      return value;
    },
    async purgeExpiredEvidence(options) { return purgeMongoExpiredEvidence(db, options); },
    async update(collection, id, transform) {
      checkId(id); const c = col(collection);
      for (let attempt = 0; attempt < 100; attempt++) {
        const old = await c.findOne({ _id: id });
        const value = transform(old?.value ?? null);
        if (value === undefined || value instanceof Promise) throw new Error('Transformasi harus sinkron dan mengembalikan nilai');
        checkValue(collection, id, value);
        if (/(?:^|_)citizen_evidence$/.test(collection) && value.sealed &&
            (new Date(value.sealedExpiresAt).getTime() <= Date.now() || (old && !old.value?.sealed))) {
          throw new Error('Segel telah kedaluwarsa');
        }
        if (!old) {
          try { await c.insertOne({ _id: id, value, _revision: randomUUID(), ...expiry(collection,id,value) }); return value; }
          catch (error) { if (error.code === 11000) continue; throw error; }
        }
        const revision = old._revision === undefined ? { $exists: false } : old._revision;
        const result = await c.updateOne({ _id: id, _revision: revision }, { $set: { value, _revision: randomUUID(), ...expiry(collection,id,value) } });
        if (result.matchedCount) return value;
      }
      throw new Error('Pembaruan bersamaan terlalu sering; coba lagi');
    },
    async list(collection, query = {}) { if (Object.keys(query).some(key => !/^[a-zA-Z0-9_-]+$/.test(key))) throw new Error('Kunci query tidak valid'); const filter = Object.fromEntries(Object.entries(query).map(([key, value]) => [`value.${key}`, value])); return (await col(collection).find(filter).toArray()).map(item => item.value); },
    async remove(collection, id) { checkId(id); return (await col(collection).deleteOne({ _id: id })).deletedCount > 0; },
    async append(collection, value) { const id = randomUUID(); await this.put(collection, id, value); return id; },
    async close() { await client.close(); },
  };
}

export function storageDriver({ driver = process.env.STORAGE_DRIVER, vercel = Boolean(process.env.VERCEL) } = {}) {
  const selected = driver || 'file';
  if (!['file', 'mongo'].includes(selected)) throw new Error('STORAGE_DRIVER harus file atau mongo');
  if (vercel && selected !== 'mongo') throw new Error('STORAGE_DRIVER=mongo diperlukan pada Vercel');
  return selected;
}

export async function createStorage(options = {}) {
  return storageDriver(options) === 'mongo' ? createMongoStorage(options) : createFileStorage(options);
}

let sharedMongo;
export function sharedMongoStorage() {
  if (!sharedMongo) sharedMongo = createMongoStorage().catch(error => { sharedMongo = undefined; throw error; });
  return sharedMongo;
}
