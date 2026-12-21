import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { storageDriver, sharedMongoStorage } from './storage/index.js';

const dir = path.resolve('.cache/news-items');
const saved = new Set();
const RETENTION = 30 * 86400000;
export function newsId(item) {
  return createHash('sha256').update(String(item.link || item.title)).digest('hex').slice(0, 20);
}

export function createNewsIndex(file = path.resolve('data/news-index.json')) {
  let entries;
  let pending = Promise.resolve();
  async function load() {
    if (!entries) {
      try { entries = JSON.parse(await readFile(file, 'utf8')); } catch { entries = {}; }
      if (!entries || Array.isArray(entries) || typeof entries !== 'object') entries = {};
    }
    return entries;
  }
  function update(items) {
    if (storageDriver() === 'mongo') return updateMongo(items);
    const work = pending.catch(() => {}).then(async () => {
      const data = await load();
      const now = Date.now();
      for (const item of items) {
        const id = newsId(item);
        const date = Number(item.publishedAt);
        if (Number.isFinite(date) && date > 0 && date < now - RETENTION) continue;
        data[id] = { ...item, id, indexedAt: now };
      }
      const kept = Object.entries(data).filter(([, item]) => {
        const date = Number(item.publishedAt) || Number(item.indexedAt);
        return Number.isFinite(date) && date >= now - RETENTION;
      }).sort((a, b) => (Number(b[1].publishedAt) || b[1].indexedAt) - (Number(a[1].publishedAt) || a[1].indexedAt)).slice(0, 20000);
      entries = Object.fromEntries(kept);
      await mkdir(path.dirname(file), { recursive: true });
      const temp = `${file}.${process.pid}.tmp`;
      await writeFile(temp, JSON.stringify(entries));
      await rename(temp, file);
    });
    pending = work;
    return work;
  }
  async function updateMongo(items) {
    const storage = await sharedMongoStorage(), now = Date.now();
    for (const item of items) {
      const id = newsId(item), date = Number(item.publishedAt);
      if (Number.isFinite(date) && date > 0 && date < now - RETENTION) continue;
      await storage.put('news_index', id, {...item, id, indexedAt:now});
    }
  }
  async function find(id) {
    if (!/^(?:[a-f0-9]{20,64}|[a-f0-9]{20}[a-z0-9]{1,4})$/i.test(id)) return null;
    if (storageDriver() === 'mongo') {
      const item = await (await sharedMongoStorage()).get('news_index', id.toLowerCase().slice(0,20));
      const date = Number(item?.publishedAt) || Number(item?.indexedAt);
      return item && date >= Date.now() - RETENTION ? item : null;
    }
    await pending.catch(() => {});
    const data = await load();
    const key = id.toLowerCase();
    const item = data[key] || data[key.slice(0, 20)];
    const date = Number(item?.publishedAt) || Number(item?.indexedAt);
    return item && date >= Date.now() - RETENTION ? item : null;
  }
  async function search(query) {
    const term = String(query).trim().slice(0, 200).toLocaleLowerCase('id-ID');
    if (!term) return [];
    await pending.catch(() => {});
    const data = storageDriver() === 'mongo' ? await (await sharedMongoStorage()).list('news_index') : Object.values(await load());
    return data.filter(item => {
      const date = Number(item.publishedAt) || Number(item.indexedAt);
      return date >= Date.now() - RETENTION && String(item.title || '').toLocaleLowerCase('id-ID').includes(term);
    }).sort((a, b) => (Number(b.publishedAt) || b.indexedAt) - (Number(a.publishedAt) || a.indexedAt)).slice(0, 20);
  }
  return { update, find, search };
}
const index = createNewsIndex();
export const searchNews = query => index.search(query);
export async function cacheNews(items) {
  const withIds = items.map(item => ({ ...item, id: newsId(item) }));
  await index.update(withIds);
  if (storageDriver() === 'mongo') { const storage = await sharedMongoStorage(); await Promise.all(withIds.map(item => storage.put('news_items', item.id, item))); return withIds; }
  await mkdir(dir, { recursive: true });
  await Promise.all(withIds.map(async item => {
    if (!saved.has(item.id)) {
      await writeFile(path.join(dir, `${item.id}.json`), JSON.stringify(item));
      saved.add(item.id);
    }
  }));
  return withIds;
}
export async function getNewsItem(id) {
  if (!/^(?:[a-f0-9]{20,64}|[a-f0-9]{20}[a-z0-9]{1,4})$/i.test(id)) return null;
  const canonical = id.toLowerCase().slice(0, 20);
  const found = await index.find(id);
  if (found) return found;
  if (storageDriver() === 'mongo') {
    const item = await (await sharedMongoStorage()).get('news_items', canonical);
    if (!item || !Number.isFinite(Number(item.publishedAt)) || Number(item.publishedAt) < Date.now() - RETENTION) return null;
    await index.update([item]); return {...item,id:canonical};
  }
  try {
    const item = JSON.parse(await readFile(path.join(dir, `${canonical}.json`), 'utf8'));
    const published = Number(item.publishedAt);
    if (!Number.isFinite(published) || published < Date.now() - RETENTION) return null;
    await index.update([item]);
    return { ...item, id: canonical };
  } catch { return null; }
}

/** Arsip berita yang telah dilihat sebelumnya, dibatasi usia dan ukuran hasil. */
export async function historicalNews({ days = 90, limit = 200 } = {}) {
  let candidates;
  if (storageDriver() === 'mongo') candidates = await (await sharedMongoStorage()).list('news_items');
  else {
    let names; try { names = await readdir(dir); } catch { return []; }
    candidates = await Promise.all(names.filter(n => /^[a-f0-9]{20}\.json$/.test(n)).map(async n => {
      try { return { ...JSON.parse(await readFile(path.join(dir, n), 'utf8')), id: n.slice(0,20) }; } catch { return null; }
    }));
  }
  return candidates.filter(x => x && Number.isFinite(x.publishedAt) && x.publishedAt <= Date.now() && x.publishedAt >= Date.now() - days*86400000 && x.highImpact?.length).sort((a,b) => b.publishedAt-a.publishedAt).slice(0,limit);
}
