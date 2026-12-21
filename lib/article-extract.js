import { cached, limiter } from './cache.js';
import { parseRss } from './sources.js';
import { getNewsItem } from './news-store.js';
// Hanya situs yang telah diidentifikasi. Redirect tidak diikuti; tautan agregator
// tidak didekode atau diakali untuk menghindari melewati batas sumber.
const allowed = ['antaranews.com', 'detik.com', 'cnbcindonesia.com', 'tempo.co', 'liputan6.com', 'republika.co.id', 'katadata.co.id'];
const cache = new Map();
const ttl = 15*60_000;
const request = limiter(1, 1000);
const feeds = [
  { match: /antara/i, url: 'https://www.antaranews.com/rss/ekonomi-bisnis.xml' },
  { match: /cnbc indonesia/i, url: 'https://www.cnbcindonesia.com/market/rss' },
  { match: /detik/i, url: 'https://news.detik.com/berita/rss' },
  { match: /republika/i, url: 'https://www.republika.co.id/rss/ekonomi/' },
  { match: /katadata/i, url: 'https://katadata.co.id/rss' },
  { match: /tempo/i, url: 'https://rss.tempo.co/bisnis' },
];
const normalizedTitle = title => String(title || '').toLocaleLowerCase('id').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function findRssMatch(article, items) {
  const title = normalizedTitle(article.title);
  if (title.length < 20) return null;
  return items.find(item => normalizedTitle(item.title) === title && Math.abs(item.publishedAt - article.publishedAt) <= 48 * 3600000) || null;
}
async function safeFetch(url) {
  const opts = { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'DukunFinanceBot/1.0' } };
  return request(() => fetch(url, opts));
}
async function checkedFetch(url, fullArticle = false) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.port || !allowedHost(parsed.hostname)) throw new Error('Sumber belum didukung.');
  const rules = await cached(`article:robots:${parsed.origin}`, ttl, async () => {
    const res = await safeFetch(`${parsed.origin}/robots.txt`);
    if (!res.ok || !(res.headers.get('content-type') || '').includes('text/plain')) throw new Error('Aturan robots belum dapat diverifikasi.');
    return boundedText(res, 250000);
  });
  if (fullArticle && /content-signal:[^\n]*\buse\s*=\s*reference/i.test(rules)) throw new Error('Penggunaan teks lengkap belum dapat diverifikasi.');
  if (!robotsAllows(rules, parsed.pathname + parsed.search)) throw new Error('Akses otomatis tidak diizinkan robots.txt.');
  return safeFetch(parsed.href);
}
async function publisherLink(article) {
  const feed = feeds.find(f => f.match.test(article.source || ''));
  if (!feed) throw new Error('RSS penerbit belum didukung.');
  const items = await cached(`article:feed:${feed.url}`, ttl, async () => {
    const response = await checkedFetch(feed.url);
    if (!response.ok) throw new Error('RSS penerbit tidak tersedia.');
    const xml = await boundedText(response);
    if (!/<rss\b/i.test(xml)) throw new Error('RSS penerbit tidak valid.');
    return parseRss(xml);
  });
  const matched = findRssMatch(article, items);
  if (!matched) throw new Error('Artikel belum ditemukan di RSS penerbit.');
  return matched.link;
}
function allowedHost(host) { return allowed.some(x => host === x || host.endsWith(`.${x}`)); }
function robotsAllows(body, target) {
  const groups = []; let agents = [], rules = [], hadRule = false;
  const flush = () => { if (agents.length) groups.push({agents,rules}); agents=[];rules=[];hadRule=false; };
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim(); const pos = line.indexOf(':'); if (pos < 0) continue;
    const key = line.slice(0,pos).trim().toLowerCase(), value = line.slice(pos+1).trim();
    if (key === 'user-agent') { if (hadRule) flush(); agents.push(value.toLowerCase()); }
    else if (agents.length && (key === 'allow' || key === 'disallow')) { hadRule=true; if (value) rules.push({key,value}); }
  }
  flush();
  // Menghormati aturan spesifik bot apabila ada; jika tidak, pakai wildcard.
  const specific = groups.filter(g => g.agents.some(a => a !== '*' && 'dukunfinancebot'.includes(a)));
  const active = specific.length ? specific : groups.filter(g => g.agents.includes('*'));
  const matching = active.flatMap(g => g.rules).filter(r => {
    const end = r.value.endsWith('$');
    const pattern = end ? r.value.slice(0, -1) : r.value;
    const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + (end ? '$' : '');
    try { return new RegExp(`^${escaped}`).test(target); } catch { return false; }
  }).sort((a,b) => b.value.length-a.value.length || (a.key === 'allow' ? -1 : 1));
  return !matching.length || matching[0].key === 'allow';
}
async function boundedText(response, max = 1000000) {
  const reader = response.body?.getReader(); if (!reader) return '';
  let length = 0, text = ''; const decoder = new TextDecoder();
  try { while (true) { const {done,value} = await reader.read(); if (done) break; length += value.length; if (length > max) throw new Error('Artikel terlalu besar'); text += decoder.decode(value,{stream:true}); } return text + decoder.decode(); }
  finally { reader.releaseLock(); }
}
const clean = html => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|amp|quot|#39|lt|gt);/gi, ' ').replace(/\s+/g,' ').trim();
function signals(html) {
  const body = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] || html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
  if (!body) return null;
  const text = clean(body);
  if (text.length < 150) return null;
  const quotes = [...text.matchAll(/[“"]([^”"]{12,300})[”"]/g)].slice(0,5);
  const names = new Set();
  for (const q of quotes) { const context = text.slice(Math.max(0,q.index-150),q.index+q[0].length+150); if (/\b(menteri|presiden|pemerintah|pejabat|kepala badan)\b/i.test(context)) names.add('pejabat'); if (/\b(warga|petani|pedagang|perajin)\b/i.test(context)) names.add('warga/pelaku'); if (/\b(ekonom|pengamat|peneliti|ahli)\b/i.test(context)) names.add('ahli'); }
  const officialNumber = /\b(bps|badan pusat statistik|bank indonesia|kementerian keuangan|kemenkeu|bapanas)\b.{0,100}\d|\d.{0,100}\b(bps|badan pusat statistik|bank indonesia|kementerian keuangan|kemenkeu|bapanas)\b/i.test(text);
  return { speaker: [...names].join(', '), officialNumber };
}
export async function extractArticle(id) {
  const old = cache.get(id); if (old && old.until > Date.now()) return old.value;
  const article = await getNewsItem(id); let value = { id, status: 'Artikel belum dapat diperiksa.' };
  try {
    if (!article) throw new Error('Berita tidak ditemukan dalam arsip.');
    const original = new URL(article.link);
    const link = allowedHost(original.hostname) ? article.link : await publisherLink(article);
    const res = await checkedFetch(link, true);
    if (!res.ok || !res.headers.get('content-type')?.includes('text/html')) throw new Error('Artikel tidak dapat diambil langsung.');
    const parsed = signals(await boundedText(res));
    value = parsed ? { id, status: 'Diperiksa pada teks artikel', ...parsed } : { id, status: 'Teks artikel tidak dapat dibaca.' };
  } catch (e) { value = { id, status: e instanceof Error ? e.message : 'Artikel belum dapat diperiksa.' }; }
  cache.set(id,{until:Date.now()+ttl,value}); return value;
}
export { robotsAllows };
