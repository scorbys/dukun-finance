import { createCronDispatcher, readDispatcherSnapshot } from './cron-dispatcher.js';
import { fetchPublicNews, sanitizePublicNews } from './public-news-snapshot.js';
import { loadPublicCrypto, sanitizeFuturesTickers } from './public-crypto-runner.js';
import { sanitizeCryptoMarkets, sanitizeCryptoBubbles } from './public-crypto-snapshot.js';
import { loadNationalFood, buildPublicFoodSnapshot, sanitizePublicFood } from './public-food-snapshot.js';
import { loadPublicCurated, sanitizePublicCurated } from './public-curated.js';
import { purgeExpiredEvidence } from './citizen-evidence.js';

const jobs = [
  {name:'retensi',intervalMs:86400000,estimatedMs:2000},
  {name:'pangan',intervalMs:86400000,estimatedMs:8000},
  {name:'kripto',intervalMs:900000,estimatedMs:4000},
  {name:'berita',intervalMs:1800000,estimatedMs:4000},
  {name:'kurasi',intervalMs:86400000,estimatedMs:1000},
];
export function createOnlineDispatcher(storage, overrides = {}) {
  const news = overrides.news || fetchPublicNews, crypto = overrides.crypto || loadPublicCrypto;
  const food = overrides.food || (async ({signal}) => buildPublicFoodSnapshot({load:() => loadNationalFood({signal})}));
  const curated = overrides.curated || loadPublicCurated;
  const publish = producer => async ({signal,publish:write}) => {
    const value = await producer({signal});
    if (signal.aborted || !await write(value)) throw new Error('Publikasi ditolak');
  };
  return createCronDispatcher({storage,jobs,runners:{
    retensi:async ({signal,deadline}) => { await (overrides.retention || purgeExpiredEvidence)(Date.now(),{store:storage,signal,maxTimeMS:Math.max(1,Math.min(5000,deadline-Date.now()))}); },
    kripto:publish(crypto), berita:publish(async args => { const value = sanitizePublicNews(await news(args)); if (!value.items.length) throw new Error('Berita kosong'); return value; }),
    pangan:publish(async args => sanitizePublicFood(await food(args))), kurasi:publish(async () => sanitizePublicCurated(await curated())),
  }});
}

const routes = {
  '/api/news': ['berita',v => sanitizePublicNews(v),1800,86400],
  '/api/crypto/markets':['kripto',v => sanitizeCryptoMarkets(v.markets),900,7200],
  '/api/crypto/bubbles':['kripto',v => sanitizeCryptoBubbles(v.bubbles),900,7200],
  '/api/futures/tickers':['kripto',v => sanitizeFuturesTickers(v.futures),900,7200],
  '/api/pangan':['pangan',v => sanitizePublicFood(v),86400,86400],
};
export async function readOnlineSnapshot(storage, path, query = new URLSearchParams(), now = Date.now()) {
  const config = routes[path];
  if (!config) return null;
  if (path === '/api/pangan') {
    const entries = [...query];
    if (entries.some(([key,value]) => ![['province',''],['city',''],['level','3']].some(([k,v])=>key===k && value===v)) || new Set(entries.map(([key])=>key)).size !== entries.length) return null;
  } else if ([...query].length) return null;
  const [name,sanitize,fresh,stale] = config, record = await readDispatcherSnapshot(storage,name);
  const age = Math.floor((now - record?.savedAt)/1000);
  if (!Number.isFinite(age) || age < 0 || (path !== '/api/pangan' && age >= fresh + stale)) return null;
  try {
    const data = sanitize(record.value);
    if (path === '/api/pangan' && age >= fresh + stale) return {data,cacheControl:'public, s-maxage=300, stale-while-revalidate=300'};
    const freshLeft = Math.max(0,fresh-age), totalLeft = fresh+stale-age;
    return {data,cacheControl:`public, s-maxage=${freshLeft}, stale-while-revalidate=${totalLeft-freshLeft}`};
  } catch { return null; }
}
