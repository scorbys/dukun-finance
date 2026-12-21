// Hanya feed dan domain artikel berikut yang boleh menjadi sumber snapshot baru.
// Data arsip atau hasil pencarian tidak digunakan.
export const PUBLIC_NEWS_FEEDS = Object.freeze([
  Object.freeze({source:'detikcom', feed:'https://news.detik.com/berita/rss', hosts:['news.detik.com','www.detik.com','finance.detik.com']}),
  Object.freeze({source:'Republika', feed:'https://www.republika.co.id/rss/ekonomi/', hosts:['republika.co.id','www.republika.co.id','ekonomi.republika.co.id']}),
  Object.freeze({source:'ANTARA', feed:'https://www.antaranews.com/rss/ekonomi.xml', hosts:['antaranews.com','www.antaranews.com']}),
  Object.freeze({source:'Project Multatuli', feed:'https://projectmultatuli.org/feed/', hosts:['projectmultatuli.org','www.projectmultatuli.org']}),
  Object.freeze({source:'Tempo', feed:'https://rss.tempo.co/bisnis', hosts:['tempo.co','www.tempo.co','bisnis.tempo.co','nasional.tempo.co']}),
  Object.freeze({source:'BBC Indonesia', feed:'https://feeds.bbci.co.uk/indonesia/rss.xml', hosts:['bbc.com','www.bbc.com','bbc.co.uk','www.bbc.co.uk']}),
  Object.freeze({source:'Bloomberg Technoz', feed:'https://www.bloombergtechnoz.com/rss', hosts:['bloombergtechnoz.com','www.bloombergtechnoz.com']}),
  Object.freeze({source:'Katadata', feed:'https://katadata.co.id/rss', hosts:['katadata.co.id','www.katadata.co.id']}),
  Object.freeze({source:'CNBC Indonesia', feed:'https://www.cnbcindonesia.com/market/rss', hosts:['cnbcindonesia.com','www.cnbcindonesia.com']}),
]);
const MAX_FEED_BYTES = 256 * 1024;
const SOCIAL = /(?:threads\.net|(?:^|[^a-z])x\.com|twitter\.com|instagram\.com|tiktok\.com|facebook\.com|fb\.com|bsky\.app|mastodon\.social)/i;
const decode = value => value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&#x([\da-f]+);|&#(\d+);|&(amp|lt|gt|quot|apos|nbsp);/gi, (all, hex, dec, named) => {
  if (hex || dec) { const n = parseInt(hex || dec, hex ? 16 : 10); return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''; }
  return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[named.toLowerCase()];
});
function tag(block, name) {
  const found = block.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}\\s*>`, 'i'));
  return found ? decode(found[1]).trim() : '';
}
function safeItem(row, source) {
  if (!row || typeof row !== 'object' || !source) return null;
  let title = typeof row.title === 'string' ? row.title : '';
  for (let i = 0; i < 3; i++) title = decode(title);
  title = title.replace(/\s+/g,' ').trim();
  if (!title || title.length > 220 || /[@"'“”‘’«»<>\u0000-\u001f\u007f]/u.test(title) || /&(?:#\w+|\w+);/.test(title) || /https?:\/\//i.test(title) || SOCIAL.test(title)) return null;
  let link;
  try {
    const url = new URL(row.link);
    if (source.source === 'BBC Indonesia' && [...url.searchParams.keys()].every(key => ['at_medium','at_campaign'].includes(key))) url.search = '';
    let decoded = url.href;
    for (let i = 0; i < 3; i++) decoded = decodeURIComponent(decoded);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash || !source.hosts.includes(url.hostname) || decoded.includes('@') || /%[\da-f]{2}/i.test(decoded) || SOCIAL.test(decoded)) return null;
    link = url.href;
  } catch { return null; }
  const time = typeof row.publishedAt === 'number' ? row.publishedAt : Date.parse(row.publishedAt);
  if (!Number.isFinite(time) || time <= 0) return null;
  const date = new Date(time);
  if (!Number.isFinite(date.getTime())) return null;
  return {title,link,publishedAt:Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()),source:source.source};
}

// Gunakan saat menulis dan membaca snapshot agar field tambahan tidak diterbitkan.
export function sanitizePublicNews(value) {
  if (!Array.isArray(value?.items)) throw new TypeError('Format snapshot berita tidak valid');
  const items = [], seen = new Set();
  for (const row of value.items.slice(0,500)) {
    const source = PUBLIC_NEWS_FEEDS.find(feed => feed.source === row?.source);
    const item = safeItem(row, source);
    if (item && !seen.has(item.link)) { seen.add(item.link); items.push(item); }
  }
  const counts = new Map();
  return {items:items.sort((a,b) => b.publishedAt - a.publishedAt).filter(item => {
    const count = counts.get(item.source) || 0;
    counts.set(item.source,count + 1);
    return count < 11;
  }).slice(0,100)};
}

async function readBounded(response, signal) {
  const length = Number(response.headers?.get('content-length'));
  if (Number.isFinite(length) && length > MAX_FEED_BYTES) throw new RangeError('Feed terlalu besar');
  if (!response.body?.getReader) throw new Error('Stream feed tidak tersedia');
  const reader = response.body.getReader(), parts = [];
  let size = 0;
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort',abort,{once:true});
  try {
    for (;;) {
      if (signal.aborted) throw new Error('Waktu feed habis');
      const {done,value} = await abortable(reader.read(),signal);
      if (signal.aborted) throw new Error('Waktu feed habis');
      if (done) break;
      size += value.byteLength;
      if (size > MAX_FEED_BYTES) throw new RangeError('Feed terlalu besar');
      parts.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const part of parts) { bytes.set(part,offset); offset += part.byteLength; }
    const contentType = response.headers?.get('content-type') || '';
    const charset = /charset\s*=\s*[\"']?([a-z0-9_-]+)/i.exec(contentType)?.[1]?.toLowerCase() || 'utf-8';
    const encoding = ({'utf-8':'utf-8','utf8':'utf-8','iso-8859-15':'iso-8859-15','iso-8859-1':'iso-8859-1'})[charset];
    if (!encoding) throw new Error('Charset feed tidak didukung');
    return new TextDecoder(encoding,{fatal:true}).decode(bytes);
  } finally { signal.removeEventListener('abort',abort); void reader.cancel().catch(() => {}); }
}

function abortable(promise, signal) {
  if (signal.aborted) return Promise.reject(new Error('Waktu feed habis'));
  return new Promise((resolve,reject) => {
    const abort = () => reject(new Error('Waktu feed habis'));
    signal.addEventListener('abort',abort,{once:true});
    Promise.resolve(promise).then(resolve,reject).finally(() => signal.removeEventListener('abort',abort));
  });
}

// Hanya untuk dispatcher cron. AbortSignal juga harus diteruskan dari dispatcher.
export async function fetchPublicNews({fetchImpl = fetch, signal, timeoutMs = 5000} = {}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10000) throw new TypeError('Timeout tidak valid');
  const deadline = AbortSignal.timeout(timeoutMs), combined = signal ? AbortSignal.any([signal,deadline]) : deadline;
  const results = await Promise.allSettled(PUBLIC_NEWS_FEEDS.map(async source => {
    const response = await abortable(fetchImpl(source.feed,{signal:combined,redirect:'error',headers:{Accept:'application/rss+xml, application/xml, text/xml'}}),combined);
    if (!response.ok || response.redirected || (response.url && response.url !== source.feed)) throw new Error('Feed tidak tersedia');
    const xml = await readBounded(response,combined);
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Feed tidak valid');
    const items = [];
    for (const match of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item\s*>/gi)) {
      if (items.length >= 100) break;
      const block = match[1];
      const item = safeItem({title:tag(block,'title'),link:tag(block,'link'),publishedAt:tag(block,'pubDate')},source);
      if (item) items.push(item);
    }
    return items;
  }));
  if (signal?.aborted || results.every(x => x.status === 'rejected')) throw new Error('Feed publik tidak tersedia');
  return sanitizePublicNews({items:results.flatMap(x => x.status === 'fulfilled' ? x.value : [])});
}
