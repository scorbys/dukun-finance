import { curatedNews, googleNews, normalizeNewsItem } from './sources.js';
import { gdeltNews } from './gdelt.js';
import { aggregate } from './sentiment.js';
import { cacheNews } from './news-store.js';

export const NEWS_CATEGORIES = ['Pasar & Ekonomi', 'Kebijakan & Politik', 'Global', 'Kripto', 'Komoditas & Pangan', 'Ekonomi rumah tangga'];
export const FOOD_QUERIES = [
  'kedelai OR "tahu tempe" OR tapioka OR singkong OR terigu OR tepung',
  'beras OR cabai OR cabe OR telur OR "minyak goreng" OR gula harga pangan',
  'pangan HET OR HAP OR "operasi pasar" OR mogok OR impor OR Bapanas OR Bulog',
];
export const HOUSEHOLD_QUERIES = [
  'pajak OR PPN OR "PPh 21" OR "opsen pajak" Indonesia',
  '"kelas menengah" OR PHK OR "daya beli" OR UMR OR UMP Indonesia',
  'BPJS OR Tapera OR cukai OR "tarif listrik" OR BBM OR "efisiensi anggaran" Indonesia',
];
export const isHouseholdNews = item => /\b(pajak|ppn|pph(?:\s*21)?|kelas menengah|phk|daya beli|umr|ump|bpjs|tapera|cukai|tarif listrik|bbm|opsen|efisiensi anggaran)\b/i.test(`${item.title || ''} ${item.summary || ''}`);
const MINERAL_QUERIES = ['"logam tanah jarang" OR "rare earth" lokasi cadangan ekspor timah'];
export const isFoodNews = item => /\b(pangan|kedelai|tahu|tempe|tapioka|singkong|terigu|tepung|beras|cabai|cabe|telur|telor|minyakita|gula|bapanas|bulog)\b/i.test(`${item.title || ''} ${item.summary || ''}`);
const aliases = {
  BTC: ['bitcoin', 'btc'], ETH: ['ethereum', 'eth', 'ether'], SOL: ['solana', 'sol'],
  BBCA: ['bank central asia', 'bbca', 'bca'], BBRI: ['bank rakyat indonesia', 'bbri', 'bri'],
  BMRI: ['bank mandiri', 'bmri'], BBNI: ['bank negara indonesia', 'bbni'],
  GOLD: ['emas', 'gold'], EMAS: ['emas', 'gold'], XAU: ['emas', 'gold'],
  OIL: ['minyak', 'crude oil', 'brent'], BRENT: ['minyak', 'crude oil', 'brent'],
  BERAS: ['beras', 'bulog'], GULA: ['gula', 'sugar'], CABAI: ['cabai', 'cabe'],
  USDIDR: ['rupiah', 'usd idr', 'bank indonesia', 'kurs dolar'], IDR: ['rupiah', 'bank indonesia'],
  EURIDR: ['rupiah', 'euro', 'kurs euro'], JPYIDR: ['rupiah', 'yen', 'kurs yen'],
  SGDIDR: ['rupiah', 'dolar singapura'], CNYIDR: ['rupiah', 'yuan'], AUDIDR: ['rupiah', 'dolar australia'],
  GBPIDR: ['rupiah', 'pound sterling'], MYRIDR: ['rupiah', 'ringgit'], SARIDR: ['rupiah', 'riyal'],
  PERAK: ['perak', 'silver'], MINYAKWTI: ['minyak', 'wti', 'crude oil'], MINYAKBRENT: ['minyak', 'brent'],
  GASALAM: ['gas alam', 'natural gas'], BATUBARAROTTERDAM: ['batubara', 'batu bara', 'coal'],
  TEMBAGA: ['tembaga', 'copper'], ALUMINIUM: ['aluminium', 'aluminum'], GANDUM: ['gandum', 'wheat'],
  JAGUNG: ['jagung', 'corn'], KEDELAI: ['kedelai', 'soybean'], KOPIARABIKA: ['kopi', 'coffee'], KAKAO: ['kakao', 'cocoa'],
};
export function assetAliases(asset) {
  const key = String(asset || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
  if (!key) return [];
  return aliases[key] || [key.toLowerCase()];
}
function normal(text) { return String(text || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }
export function matchesAsset(item, asset) {
  const text = ` ${normal(`${item.title || ''} ${item.summary || ''}`)} `;
  return assetAliases(asset).some(alias => text.includes(` ${normal(alias)} `));
}
export function isMarketNews(item) {
  const text = `${item.title || ''} ${item.summary || ''}`;
  if (/\b(?:saham|shares?|stock)\b/i.test(text) && /\$\s*[\d,.]+/.test(text) && !/\b(?:BEI|IDX|Indonesia|IHSG)\b/i.test(text)) return false;
  if (/(?:insider|orang dalam|direktur|direksi|pejabat|chief|officer).{0,100}(?:jual|beli|menjual|membeli|sells?|buys?|shares?|saham)|(?:sells?|buys?|menjual|membeli).{0,100}(?:shares?|saham)/i.test(text) && /\$[\d,.]+/.test(text) && !/\b(?:BEI|IDX|Indonesia|IHSG)\b/i.test(text)) return false;
  if (/\b(profile|biography|biografi|profil|event|acara|konser|tiket|wisata|natal)\b/i.test(item.title || '')) return false;
  return Boolean(item.source) && /\b(saham|bursa|ihsg|indeks|pasar|ekonomi|inflasi|rupiah|dolar|kurs|suku bunga|bank|kredit|obligasi|yield|investasi|investor|apbn|fiskal|pajak|perdagangan|ekspor|impor|pdb|komoditas|minyak|emas|kripto|bitcoin|stocks?|markets?|economy|economic|inflation|bonds?|rates?|forex|currency|trade|oil|gold|fed)\b/i.test(`${item.title || ''} ${item.summary || ''}`);
}
export function categorize(item) {
  const t = normal(`${item.title || ''} ${item.summary || ''}`);
  const matches = (pattern) => pattern.test(t);
  if (isHouseholdNews(item)) return NEWS_CATEGORIES[5];
  if (isFoodNews(item)) return NEWS_CATEGORIES[4];
  if (matches(/\b(bitcoin|btc|ethereum|eth|kripto|crypto|cryptocurrency|altcoin|blockchain|solana)\b/)) return NEWS_CATEGORIES[3];
  if (matches(/\b(emas|gold|minyak|brent|oil|komoditas|beras|bulog|pangan|cabai|gula|sawit|cpo|batubara|batu bara|nickel|nikel)\b/)) return NEWS_CATEGORIES[4];
  if (matches(/\b(global|the fed|federal reserve|fomc|wall street|amerika|china|tiongkok|eropa|dunia|perang|geopolitik)\b/)) return NEWS_CATEGORIES[2];
  if (matches(/\b(politik|pemilu|pilpres|parlemen|presiden|menteri|pemerintah|apbn|kebijakan|pajak|regulasi|uu|dpr)\b/)) return NEWS_CATEGORIES[1];
  return NEWS_CATEGORIES[0];
}
function dedupe(items) {
  const seen = new Set();
  return items.filter(item => {
    const key = normal(item.title);
    if (!key || seen.has(key)) return false;
    seen.add(key); return true;
  });
}
/** Berita kurasi, ditambah pencarian publik Google News khusus aset bila diminta. */
export async function newsFeed({ asset = '' } = {}) {
  const terms = assetAliases(asset);
  const tasks = [curatedNews(), ...(terms.length ? [googleNews(terms.map(term => `"${term}"`).join(' OR '), { when: '7d' })] : [...FOOD_QUERIES, ...HOUSEHOLD_QUERIES, ...MINERAL_QUERIES].map(query => googleNews(query, { when: '7d' })))];
  const results = await Promise.allSettled(tasks);
  const curated = results[0].status === 'fulfilled' ? results[0].value : { items: [], errors: [{ source: 'Kurasi', error: String(results[0].reason?.message || results[0].reason) }] };
  const errors = [...(curated.errors || [])];
  let items = [...curated.items];
  if (terms.length && results[1].status === 'fulfilled') items.push(...results[1].value);
  else if (terms.length) errors.push({ source: 'Google News', error: String(results[1].reason?.message || results[1].reason) });
  if (!terms.length) results.slice(1).forEach((result, i) => {
    if (result.status === 'fulfilled') items.push(...result.value.filter(i < FOOD_QUERIES.length ? isFoodNews : isHouseholdNews));
    else errors.push({ source: `Google News ${i < FOOD_QUERIES.length ? 'Pangan' : 'Ekonomi rumah tangga'} ${i + 1}`, error: String(result.reason?.message || result.reason) });
  });
  if (!terms.length) {
    const global = await gdeltNews();
    items.push(...global.items);
    if (global.error) errors.push({ source: 'GDELT', error: global.error });
  }
  items = dedupe(items.map(normalizeNewsItem)).filter(item => !/investing\.com/i.test(`${item.source || ''} ${item.link || ''}`) && (!terms.length || matchesAsset(item, asset)));
  items = aggregate(items).items.map(item => ({ ...item, food: isFoodNews(item), highImpact: isMarketNews(item) ? item.highImpact : [], category: categorize(item) }));
  items = terms.length ? items.slice(0, 5) : items;
  try { items = await cacheNews(items); } catch { /* Umpan tetap tersedia jika cache disk gagal. */ }
  return { items, errors, asset: terms.length ? String(asset) : null };
}
