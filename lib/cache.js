// Cache dengan TTL: di memori + disimpan ke disk (.cache/) supaya restart server tidak
// membanjiri sumber data (Yahoo membatasi request per IP). Data lama dipakai jika sumber error.
import "./env.js";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { fileURLToPath } from "node:url";
import { storageDriver } from "./storage/index.js";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".cache");
const useMongo = storageDriver() === 'mongo';
if (useMongo && !process.env.MONGODB_URI) throw new Error('MONGODB_URI diperlukan untuk penyimpanan Mongo');
if (!useMongo) fs.mkdirSync(DIR, { recursive: true });

let mongoStorage;
function getMongoStorage() { return mongoStorage ||= import('./storage/index.js').then(({createMongoStorage}) => createMongoStorage()); }
// Hanya kunci pasar statis; pencarian bebas dan data sosial tetap di memori.
export const persistentCacheKey = key => /^(?:gate:tickers|gate:contract-tick-sizes|gate:btcdata|cg:trending|bp:prov|commodities:v3|bi-jisdor-v1|forex:exchange-rate-api:spot:v1|stocks:scan:idx:v1|food:cianjur:v1|food:pink-sheet-monthly:v2|food:bapanas-monthly-jan2026:v1|food:frankfurter-monthly-usdidr:v1)$/.test(key);
const store = new Map();
const observations = new AsyncLocalStorage();
export async function observeCache(fn) {
  const entries = [];
  const value = await observations.run(entries, fn);
  return { value, entries };
}
function observe(key, hit) {
  observations.getStore()?.push({key, savedAt:hit.savedAt ?? null, stale:Boolean(hit.stale)});
}
const fileOf = (key) => path.join(DIR, crypto.createHash("sha1").update(key).digest("hex") + ".json");

async function readDisk(key) {
  if (useMongo) return persistentCacheKey(key) ? (await getMongoStorage()).get('cache', key) : null;
  try {
    return JSON.parse(fs.readFileSync(fileOf(key), "utf8"));
  } catch {
    return null;
  }
}

export async function cached(key, ttlMs, fn) {
  const now = Date.now();
  let hit = store.get(key);
  if (!hit) {
    const disk = await readDisk(key);
    if (disk) store.set(key, (hit = { value: disk.value, savedAt:disk.savedAt, expires: disk.savedAt + ttlMs }));
  }
  if (hit && hit.expires > now && hit.value !== undefined) { observe(key,hit); return hit.value; }
  if (hit?.pending) { const value=await hit.pending; observe(key,store.get(key) || {}); return value; }

  const pending = (async () => {
    try {
      const value = await fn();
      const savedAt=Date.now();
      store.set(key, { value, savedAt, expires: savedAt + ttlMs });
      if (useMongo && persistentCacheKey(key)) await (await getMongoStorage()).put('cache', key, { key, savedAt, value });
      else if (useMongo) { /* Cache sosial dan pencarian bebas hanya di memori. */ }
      else fs.writeFile(fileOf(key), JSON.stringify({ key, savedAt, value }), () => {});
      return value;
    } catch (err) {
      if (hit && hit.value !== undefined) {
        // Sumber sedang error: pakai data terakhir, coba lagi 2 menit lagi.
        store.set(key, { value: hit.value, savedAt:hit.savedAt, expires: Date.now() + 120_000, stale: true });
        return hit.value;
      }
      store.delete(key);
      throw err;
    }
  })();
  store.set(key, { ...(hit || {}), pending });
  const value=await pending; observe(key,store.get(key) || {}); return value;
}

/** Batasi jumlah request serentak ke satu host + jeda antar request. */
export function limiter(concurrency = 2, gapMs = 250) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= concurrency || !queue.length) return;
    active++;
    const { fn, resolve, reject } = queue.shift();
    fn().then(resolve, reject).finally(() => setTimeout(() => { active--; next(); }, gapMs));
  };
  return (fn) => new Promise((resolve, reject) => { queue.push({ fn, resolve, reject }); next(); });
}
