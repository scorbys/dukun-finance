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
  'timestamp','generatedAt','updatedAt','asOf','url','link','label','name','title',
]);
const SAFE_WORDS = new Set([...ISSUES,...SOURCES,'tidak diketahui','ok','error','success']);
const METRIC_FIELDS = new Set(['count','uniqueActors']);
const LABEL_FIELDS = new Set(['label','name','title']);
// Nilai ditetapkan dalam kode, tidak berasal dari data warga atau penyedia eksternal.
const SAFE_LABELS = new Set([
  'BI-Rate', 'IHSG', 'USD/IDR', 'SBN 10Y',
  'Nasdaq 5 hari', 'Indeks Dolar (DXY) 5 hari', 'Yield US 10Y 5 hari',
  'USD/IDR 5 hari (rupiah melemah = negatif)', 'Yield SBN 10Y (perubahan dari berita)',
  'IHSG 5 hari', 'USD/IDR · JISDOR BI', 'Selisih BI − Fed (titik tengah)',
  'PDB nominal · triwulan III, tahunan', 'Spread SBN 10Y − UST 10Y',
  'Badan Pangan Nasional', 'PIHPS', 'SISKAPERBAPO', 'Pasardana',
  'Terigu curah', 'Minyak goreng curah', 'Gula konsumsi', 'Kedelai impor',
]);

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
    if (LABEL_FIELDS.has(key)) return typeof item === 'string' && SAFE_LABELS.has(item) ? item : undefined;
    if (Array.isArray(item)) return item.map(entry => filter(entry)).filter(entry => entry !== undefined && (entry === null || typeof entry !== 'object' || Array.isArray(entry) || Object.keys(entry).length > 0));
    if (item === null || typeof item === 'boolean') return item;
    if (typeof item === 'number') {
      if (!Number.isFinite(item) || (METRIC_FIELDS.has(key) && !aggregate)) return undefined;
      if (['timestamp','generatedAt','updatedAt','asOf'].includes(key)) {
        const date = new Date(item);
        return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : undefined;
      }
      return item;
    }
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

// Skema ini hanya untuk dua endpoint data pasar, bukan konten sosial.
const MACRO_DESCRIPTORS = Object.freeze({
  bi:['Suku bunga','BI-Rate','%'], fed:['Suku bunga','Fed Funds · titik tengah','%'],
  lps:['Suku bunga','Suku bunga penjaminan LPS · rupiah bank umum','%'],
  sbn2:['Yield','SBN 2Y','%'], sbn5:['Yield','SBN 5Y','%'], sbn10:['Yield','SBN 10Y','%'], ust10:['Yield','UST 10Y','%'],
  dxy:['Rupiah','Indeks dolar DXY',''], m0:['Likuiditas & perbankan','Uang primer M0 YoY','%'],
  m2:['Likuiditas & perbankan','Uang beredar M2 YoY','%'], credit:['Likuiditas & perbankan','Pertumbuhan kredit YoY','%'],
  dpk:['Likuiditas & perbankan','Pertumbuhan DPK YoY','%'], cpi:['Riil & fiskal','Inflasi YoY','%'],
  gdp:['Riil & fiskal','PDB YoY','%'], deficit:['Riil & fiskal','Defisit APBN / PDB','%'],
  reserves:['Riil & fiskal','Cadangan devisa','miliar USD'], reservesImport:['Riil & fiskal','Cakupan devisa · impor','bulan impor'],
  reservesDebt:['Riil & fiskal','Cakupan devisa · impor & utang pemerintah','bulan'], trade:['Riil & fiskal','Neraca dagang · surplus','miliar USD'],
  usdidr:['Rupiah','USD/IDR','IDR'], usd1m:['Rupiah','USD/IDR 1 bulan','%'], usdytd:['Rupiah','USD/IDR YTD','%'],
  jisdor:['Rupiah','USD/IDR · JISDOR BI','IDR'], policySpread:['Suku bunga','Selisih BI − Fed (titik tengah)','poin persentase'],
  nominalGdp:['Pertumbuhan dan utang','PDB nominal · triwulan III, tahunan','%'], yieldSpread:['Yield','Spread SBN 10Y − UST 10Y','poin persentase'],
});
const STOCK_NUMBERS = ['price','previousClose','change1d','change1w','volume','value','beta','freeFloat','per','pbv','roe','capitalization','change1m','ytd','change1y'];
const MARKET_SOURCES = new Set(['Bank Indonesia','Federal Reserve','BPS','Yahoo Finance','Pasardana','ECB','Bank Indonesia · JISDOR']);
const STOCK_SECTORS = new Set(['Energy','Basic Materials','Industrials','Consumer Non-Cyclicals','Consumer Cyclicals','Healthcare','Financials','Properties & Real Estate','Technology','Infrastructures','Transportation & Logistic']);
function marketNumber(value) { return typeof value === 'number' && Number.isFinite(value) ? value : null; }
function marketDate(value) {
  if (typeof value !== 'string') return null;
  // Periode statistik resmi dapat berupa bulan, kuartal, hari, atau pasangan hari.
  return /^\d{4}-(?:\d{2}(?:-\d{2})?|Q[1-4])(?:[– /]+\d{4}-\d{2}-\d{2})?$/.test(value) ? value : null;
}

/** Mengembalikan null untuk endpoint yang tidak mempunyai skema khusus. */
export function publicMarketData(path, value) {
  if (path === '/api/stocks/snapshot') {
    const items = Array.isArray(value?.items) ? value.items : [];
    return {sources:[{name:'Pasardana'}],items:items.flatMap(item => {
      if (!item || typeof item.symbol !== 'string' || !/^[A-Z]{4}$/.test(item.symbol)) return [];
      const stock = {symbol:item.symbol,name:item.symbol,sector:STOCK_SECTORS.has(item.sector) ? item.sector : 'Tidak tersedia',date:marketDate(item.date)};
      for (const field of STOCK_NUMBERS) if (Object.hasOwn(item,field)) stock[field] = marketNumber(item[field]);
      return [stock];
    })};
  }
  if (path === '/api/macro') {
    const items = Array.isArray(value?.items) ? value.items : [];
    const safeItems = items.flatMap(item => {
      if (!item || typeof item.id !== 'string' || !Object.hasOwn(MACRO_DESCRIPTORS,item.id)) return [];
      const [group,label,unit] = MACRO_DESCRIPTORS[item.id];
      const result = {id:item.id,group,label,unit,value:marketNumber(item.value),previous:marketNumber(item.previous),date:marketDate(item.date),source:MARKET_SOURCES.has(item.source) ? item.source : null,url:trustedUrl(item.url) ?? null};
      if (Object.hasOwn(item,'change1d')) result.change1d = marketNumber(item.change1d);
      return [result];
    });
    const compare = value?.rateComparison;
    const rateComparison = compare && typeof compare === 'object' ? {differencePercent:marketNumber(compare.differencePercent),warning:compare.warning === true,ecbDate:marketDate(compare.ecbDate),jisdorDate:marketDate(compare.jisdorDate)} : null;
    return {items:safeItems,rateComparison,note:'Sumber dan periode ditampilkan per indikator; data manual memerlukan pemeriksaan berkala.'};
  }
  return null;
}
