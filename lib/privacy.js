import { safeProvince } from './evidence-crypto.js';

const ISSUES = new Set(['tapioka','singkong','terigu','kedelai','tahu','beras','cabai','minyak goreng','telur','gula','tepung','lainnya']);
const SOURCES = new Set(['Threads','Instagram','Stockbit','X','Facebook','TikTok','YouTube','Berita/Media','Lainnya']);
const trustedAggregates = new WeakSet();

// Sel diterbitkan hanya bila sedikitnya lima aktor berbeda dapat dibuktikan.
export function aggregateEvidence(rows) {
  const groups = new Map();
  for (const row of rows) {
    const issue = String(row.commodity || '').toLowerCase();
    const safeIssue = ISSUES.has(issue) ? issue : 'lainnya';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(row.date || '') ? row.date : 'tidak diketahui';
    const source = SOURCES.has(row.platform) ? row.platform : 'Lainnya';
    const region = safeProvince(row.region);
    const key = JSON.stringify([safeIssue,date,source,region]);
    const item = groups.get(key) || {issue:safeIssue,date,source,region,count:0,actors:new Set()};
    item.count++;
    if (/^[a-f0-9]{16}$/.test(row.actorId || '')) item.actors.add(row.actorId);
    groups.set(key,item);
  }
  const items = [...groups.values()].filter(item => item.actors.size >= 5).map(({actors,...item}) => {
    const result = {...item,count:'≥5',uniqueActors:'≥5'};
    trustedAggregates.add(result);
    return result;
  });
  return {items,anonymous:true};
}

// Host eksplisit, tanpa wildcard dan tanpa parameter yang dapat membawa data privat.
const TRUSTED_HOSTS = new Set([
  'www.bi.go.id','bi.go.id','www.bps.go.id','bps.go.id','www.idx.co.id','idx.co.id',
  'setkab.go.id','presidenri.go.id','peraturan.bpk.go.id','jdih.kemenkeu.go.id',
  'www.antaranews.com','antaranews.com','tirto.id','www.cnnindonesia.com',
  'www.cnbcindonesia.com','news.detik.com','finance.detik.com',
]);
const OBJECT_FIELDS = new Set([
  'items','data','result','results','series','history','points','rows','values',
  'issue','date','day','source','region','count','uniqueActors','anonymous',
  'ok','status','error','value','price','open','high','low','close','volume',
  'timestamp','generatedAt','updatedAt','asOf','url','link',
]);
const SAFE_WORDS = new Set([...ISSUES,...SOURCES,'tidak diketahui','ok','error','success']);
const METRIC_FIELDS = new Set(['count','uniqueActors']);

function trustedUrl(input) {
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || !TRUSTED_HOSTS.has(url.hostname) || url.username || url.password || url.port) return null;
    // Parameter dan fragmen tidak dibutuhkan untuk mengidentifikasi sumber.
    // Path, parameter, dan fragmen dapat memuat identitas atau kutipan.
    return `${url.origin}/`;
  } catch { return null; }
}

// Hanya bidang dan nilai berjenis jelas yang melewati batas publik. Teks bebas
// memerlukan skema khusus pada endpoint, bukan tebakan berdasarkan isinya.
export function publicData(value) {
  function filter(item, key = '', aggregate = false) {
    if (Array.isArray(item)) return item.map(entry => filter(entry)).filter(entry => entry !== undefined);
    if (item === null || typeof item === 'boolean') return item;
    if (typeof item === 'number') return Number.isFinite(item) && (!METRIC_FIELDS.has(key) || aggregate) ? item : undefined;
    if (typeof item === 'string') {
      if (key === 'url' || key === 'link') return trustedUrl(item) ?? undefined;
      if (aggregate && METRIC_FIELDS.has(key) && item === '≥5') return item;
      if (SAFE_WORDS.has(item)) return item;
      if (/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)?$/.test(item)) return item.slice(0, 10);
      return undefined;
    }
    if (!item || typeof item !== 'object') return undefined;
    const result = {};
    const isAggregate = trustedAggregates.has(item);
    for (const [field, entry] of Object.entries(item)) {
      if (!OBJECT_FIELDS.has(field)) continue;
      const filtered = filter(entry, field, isAggregate);
      if (filtered !== undefined) result[field] = filtered;
    }
    return result;
  }
  return filter(value);
}
