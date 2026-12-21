// Pengambil data dari sumber publik gratis (tanpa API key):
//  - Yahoo Finance chart API  : IHSG (^JKSE), saham BEI (*.JK), USD/IDR, US 10Y, dll.
//  - CoinGecko                : harga kripto
//  - Google News RSS          : berita nasional / perusahaan / kripto
//  - Mastodon (tag timeline)  : postingan media sosial publik
//  - X/Twitter API v2         : opsional, hanya jika X_BEARER_TOKEN di-set
import { cached, limiter } from "./cache.js";
import { foodRelevant } from "./social-audience.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const yahooBackoffFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.cache', 'yahoo-backoff.json');
let yahooBlockedUntil = 0;
try { yahooBlockedUntil = Number(JSON.parse(fs.readFileSync(yahooBackoffFile, 'utf8')).until) || 0; } catch {}
let yahooTail = Promise.resolve();
let yahooLastRequest = 0;
function yahooQueue(fn) {
  const request = yahooTail.then(async () => {
    if (Date.now() < yahooBlockedUntil) throw new Error("Yahoo dibatasi; coba lagi setelah 15 menit");
    const wait = 2000 - (Date.now() - yahooLastRequest);
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    yahooLastRequest = Date.now();
    return fn();
  });
  yahooTail = request.catch(() => {});
  return request;
}

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

async function getText(url, { timeout = 15000, headers = {} } = {}) {
  const coingeckoKey = new URL(url).hostname === "api.coingecko.com" ? process.env.COINGECKO_DEMO_API_KEY : null;
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "*/*", ...(coingeckoKey ? { "x-cg-demo-api-key": coingeckoKey } : {}), ...headers },
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} dari ${new URL(url).host}`);
  return res.text();
}

async function getJSON(url, opts) {
  return JSON.parse(await getText(url, opts));
}

// ---------------------------------------------------------------- Harga

/** Normalisasi kode saham: "bbca" -> "BBCA.JK", "ihsg" -> "^JKSE". */
export function normalizeStockSymbol(input) {
  const s = String(input || "").trim().toUpperCase();
  if (!s || s === "IHSG" || s === "JKSE" || s === "COMPOSITE") return "^JKSE";
  if (s === "LQ45") return "^JKLQ45";
  if (s.startsWith("^") || s.includes(".") || s.includes("=")) return s;
  return `${s}.JK`;
}

/** Riwayat harian dari Yahoo Finance. Mengembalikan {symbol, name, currency, points:[{t, close, high, low, volume}], last, marketState}. */
export function yahooHistory(symbol, range = "1y") {
  return cached(`yh:${symbol}:${range}`, 12 * 3600_000, async () => {
    const path = `/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d&includePrePost=false`;
    const data = await yahooQueue(async () => {
      if (Date.now() < yahooBlockedUntil) throw new Error("Yahoo dibatasi; coba lagi setelah 15 menit");
      try { return await getJSON(`https://query1.finance.yahoo.com${path}`); }
      catch (e) { if (/HTTP 429\b/.test(e.message)) {
        yahooBlockedUntil = Date.now() + 15 * 60_000;
        try { fs.writeFileSync(yahooBackoffFile, JSON.stringify({ until: yahooBlockedUntil })); } catch {}
      } throw e; }
    });
    const r = data?.chart?.result?.[0];
    if (!r || !r.timestamp) throw new Error(`Simbol ${symbol} tidak ditemukan di Yahoo Finance`);
    const q = r.indicators.quote[0];
    const points = [];
    const partialPoints = [];
    r.timestamp.forEach((ts, i) => {
      const close = q.close[i];
      if (close == null || !Number.isFinite(close)) {
        if ([q.open?.[i], q.high?.[i], q.low?.[i]].every(Number.isFinite)) partialPoints.push({ t: ts * 1000, open: q.open[i], high: q.high[i], low: q.low[i], close: null, ohlcObserved: true, volumeObserved: false });
        return;
      }
      points.push({ t: ts * 1000, open: q.open?.[i] ?? close, close, high: q.high[i] ?? close, low: q.low[i] ?? close, volume: q.volume[i] ?? 0, ohlcObserved: [q.open?.[i], q.high?.[i], q.low?.[i]].every(Number.isFinite), volumeObserved: Number.isFinite(q.volume?.[i]) });
    });
    const meta = r.meta;
    // Tambahkan harga realtime sebagai titik terakhir jika lebih baru.
    if (meta.regularMarketPrice && points.length) {
      const lastT = points[points.length - 1].t;
      const mt = (meta.regularMarketTime || 0) * 1000;
      if (new Date(mt).toDateString() !== new Date(lastT).toDateString() && mt > lastT) {
        points.push({ t: mt, close: meta.regularMarketPrice, high: meta.regularMarketPrice, low: meta.regularMarketPrice, volume: 0 });
      } else {
        points[points.length - 1].close = meta.regularMarketPrice;
      }
    }
    return {
      symbol,
      name: meta.longName || meta.shortName || symbol,
      currency: meta.currency || "IDR",
      exchangeTz: meta.exchangeTimezoneName,
      lastUpdate: (meta.regularMarketTime || 0) * 1000,
      points,
      partialPoints,
    };
  });
}

/** Cari ID CoinGecko dari input bebas ("btc", "Bitcoin", "solana"). */
export function resolveCoin(input) {
  const q = String(input || "bitcoin").trim().toLowerCase();
  return cached(`cgs:${q}`, 24 * 3600_000, async () => {
    const data = await getJSON(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`);
    const coins = data.coins || [];
    const exact = coins.find((c) => c.symbol.toLowerCase() === q || c.id === q || c.name.toLowerCase() === q);
    const coin = exact || coins[0];
    if (!coin) throw new Error(`Koin "${input}" tidak ditemukan`);
    return { id: coin.id, symbol: coin.symbol.toUpperCase(), name: coin.name };
  });
}

/** Riwayat harian kripto (USD) dari CoinGecko. */
export function coinHistory(coinId, days = 365) {
  return cached(`cgh:${coinId}:${days}`, 5 * 60_000, async () => {
    const data = await getJSON(
      `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(coinId)}/market_chart?vs_currency=usd&days=${days}&interval=daily`
    );
    const vols = new Map((data.total_volumes || []).map(([t, v]) => [t, v]));
    const points = (data.prices || []).map(([t, p]) => ({ t, close: p, high: p, low: p, volume: vols.get(t) ?? 0 }));
    // CoinGecko bisa mengembalikan 2 titik untuk hari ini; ambil satu per hari (yang terakhir).
    const byDay = new Map();
    for (const p of points) byDay.set(new Date(p.t).toISOString().slice(0, 10), p);
    return { symbol: coinId, currency: "USD", lastUpdate: Date.now(), points: [...byDay.values()] };
  });
}

/** Pasar kripto teratas (CoinGecko), termasuk perubahan 1 jam, 24 jam, 7 hari, 30 hari. */
export function coinMarkets(perPage = 100, page = 1) {
  return cached(`cgm:spark:${perPage}:${page}`, 5 * 60_000, () =>
    getJSON(
      `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${perPage}&page=${page}&price_change_percentage=1h,24h,7d,30d&sparkline=true`
    )
  );
}

/** Koin yang sedang trending dicari di CoinGecko. */
export function coinTrending() {
  return cached("cg:trending", 10 * 60_000, async () => {
    const d = await getJSON("https://api.coingecko.com/api/v3/search/trending");
    return (d.coins || []).map((c) => ({ id: c.item.id, symbol: c.item.symbol.toUpperCase(), name: c.item.name, rank: c.item.score + 1 }));
  });
}

// ---------------------------------------------------------------- Berita

function decodeEntities(s) {
  return String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function stripHtml(s) {
  return decodeEntities(String(s || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeNewsItem(item) {
  const title = String(item.title || '').replace(/\s+-\s+(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+\s*$/i, '').trim();
  const source = /^kompas(?:\.com)?$/i.test(String(item.source || '').trim()) ? 'Kompas' : item.source;
  return { ...item, title, source };
}

export function parseRss(xml) {
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const block = m[1];
    const tag = (name) => {
      const mm = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
      return mm ? decodeEntities(mm[1]).trim() : "";
    };
    let title = stripHtml(tag("title"));
    let source = stripHtml(tag("source"));
    // Google News menambahkan " - Nama Media" di akhir judul.
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    const pub = Date.parse(tag("pubDate"));
    items.push({
      title,
      link: tag("link"),
      source: source || "",
      publishedAt: Number.isFinite(pub) ? pub : Date.now(),
      summary: stripHtml(tag("description")).slice(0, 300),
    });
  }
  return items.map(normalizeNewsItem);
}

export const BLOCKED_NEWS_DOMAINS = ["investing.com"];

function allowedNews(item) {
  const text = `${item.link || ""} ${item.source || ""}`.toLowerCase();
  return !BLOCKED_NEWS_DOMAINS.some((domain) => text.includes(domain) || text.includes(domain.split(".")[0]));
}

/** Berita dari Google News (bahasa Indonesia atau Inggris). when: "1d" | "7d" dst. */
export function googleNews(query, { lang = "id", when = "7d" } = {}) {
  const q = when ? `${query} when:${when}` : query;
  const params =
    lang === "en" ? "hl=en-US&gl=US&ceid=US:en" : "hl=id&gl=ID&ceid=ID:id";
  return cached(`gn:${lang}:${q}`, 10 * 60_000, async () => {
    const xml = await getText(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&${params}`);
    return parseRss(xml);
  }).then((items) => items.map(normalizeNewsItem).filter(allowedNews));
}

/** Berita pasar CNBC Indonesia (umum, bukan per emiten). */
export function cnbcMarketNews() {
  return cached("cnbc:market", 10 * 60_000, async () => parseRss(await getText("https://www.cnbcindonesia.com/market/rss")));
}

const CURATED_FEEDS = [
  ["Tempo Bisnis", "https://rss.tempo.co/bisnis"],
  ["Tempo Nasional", "https://rss.tempo.co/nasional"],
  ["BBC Indonesia", "https://feeds.bbci.co.uk/indonesia/rss.xml"],
  ["Bloomberg Technoz", "https://www.bloombergtechnoz.com/rss"],
  ["Katadata", "https://katadata.co.id/rss"],
  ["CNBC Indonesia", "https://www.cnbcindonesia.com/market/rss"],
];

/** Gabungkan RSS dan pencarian Google News tanpa mengakses halaman artikel. */
export function curatedNews() {
  return cached("curated:news:v3", 10 * 60_000, async () => {
    const sources = [...CURATED_FEEDS.map(([name, url]) => ({ name, load: async () => parseRss(await getText(url)) })),
      { name: "Project Multatuli", load: () => cached("research:multatuli:rss", 3600000, async () => parseRss(await getText("https://projectmultatuli.org/feed/", {headers:{"User-Agent":"DukunFinanceBot/1.0 (RSS reader)"}})).filter(item => { try { return new URL(item.link).hostname === "projectmultatuli.org"; } catch { return false; } }).map(item => ({...item, sourceType:"riset_investigasi"}))) },
      { name: "Kompas", load: () => googleNews("site:kompas.com Indonesia") },
      { name: "kumparan", load: async () => (await googleNews("site:kumparan.com (ekonomi OR pangan OR saham OR rupiah OR kebijakan)")).map(({title,link,publishedAt}) => ({title,link,publishedAt})) },
      { name: "Bloomberg", load: () => googleNews("site:bloomberg.com Indonesia", { lang: "en" }) }];
    const results = await Promise.allSettled(sources.map(async ({ name, load }) => (await load()).map((item) => ({ ...item, source: name }))));
    const errors = [];
    const items = [];
    results.forEach((result, i) => result.status === "fulfilled" ? items.push(...result.value.filter(allowedNews)) : errors.push({ source: sources[i].name, error: String(result.reason?.message || result.reason) }));
    items.sort((a, b) => b.publishedAt - a.publishedAt);
    const seen = new Set();
    return { items: items.filter((item) => {
      const key = item.title.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      if (!key || seen.has(key)) return false;
      seen.add(key); return true;
    }), errors };
  }).then(result => ({ ...result, items: result.items.map(normalizeNewsItem) }));
}

/**
 * Coba baca yield SBN 10 tahun dari judul berita terbaru.
 * Tidak ada API publik gratis untuk yield SBN, jadi ini estimasi dari headline
 * (mis. "Yield SBN tenor 10 tahun naik ke 6,85%"). Bisa ditimpa via env SBN_YIELD_10Y.
 */
export async function sbnYield() {
  if (process.env.SBN_YIELD_10Y) {
    return { value: Number(process.env.SBN_YIELD_10Y), source: "manual (env SBN_YIELD_10Y)", observations: [] };
  }
  return cached("sbn:yield", 30 * 60_000, async () => {
    const items = await googleNews('yield SBN 10 tahun', { when: "14d" });
    const obs = [];
    for (const it of items) {
      const text = `${it.title} ${it.summary}`;
      if (!/yield|imbal hasil/i.test(text) || !/10\s*tahun|10Y|acuan|benchmark/i.test(text)) continue;
      for (const m of text.matchAll(/(\d{1,2}[.,]\d{1,3})\s?%/g)) {
        const v = Number(m[1].replace(",", "."));
        if (v >= 4 && v <= 12) {
          obs.push({ value: v, at: it.publishedAt, title: it.title, source: it.source });
          break;
        }
      }
    }
    obs.sort((a, b) => b.at - a.at);
    if (!obs.length) return { value: null, source: "tidak ditemukan di berita", observations: [] };
    // Median dari 3 observasi terbaru agar tidak mudah salah baca.
    const recent = obs.slice(0, 3).map((o) => o.value).sort((a, b) => a - b);
    const older = obs.slice(3, 8).map((o) => o.value).sort((a, b) => a - b);
    const med = (arr) => arr[Math.floor(arr.length / 2)];
    return {
      value: med(recent),
      previous: older.length ? med(older) : null,
      source: "diekstrak dari headline berita (perkiraan)",
      observations: obs.slice(0, 8),
    };
  });
}

// ---------------------------------------------------------------- Media sosial

const blueskyLimit = limiter(1, 1000);
let blueskyBlockedUntil = 0;
function blueskyGet(url) {
  return blueskyLimit(async () => {
    if (Date.now() < blueskyBlockedUntil) throw new Error('Bluesky dibatasi; coba lagi nanti');
    try { return await getJSON(url); }
    catch (error) { if (String(error.message).includes('HTTP 429')) blueskyBlockedUntil = Date.now() + 15 * 60_000; throw error; }
  });
}
async function blueskyRelations(post) {
  const requests = [
    ...(post.replyCount ? [['app.bsky.feed.getPostThread', 'reply']] : []),
    ...(post.repostCount ? [['app.bsky.feed.getRepostedBy', 'repost']] : []),
    ...(post.quoteCount ? [['app.bsky.feed.getQuotes', 'quote']] : []),
  ];
  const relations = [];
  for (const [method, type] of requests) {
    try {
      const data = await cached(`bsky:relation:${method}:${post.uri}`, 15 * 60_000, () => blueskyGet(`https://api.bsky.app/xrpc/${method}?${new URLSearchParams({ uri: post.uri, limit: '30', depth: '1' })}`));
      const authors = type === 'reply' ? (data.thread?.replies || []).map(x => x.post?.author?.handle) : type === 'repost' ? (data.repostedBy || []).map(x => x.handle) : (data.posts || []).map(x => x.author?.handle);
      relations.push(...authors.filter(Boolean).map(author => ({ author, type })));
    } catch { /* sumber terbatas: jangan mengarang relasi */ }
  }
  return relations;
}
/** Pencarian AppView publik; halaman dibatasi agar tidak membanjiri sumber. */
export function selectBlueskyCandidates(posts, query) {
  const relevant = foodRelevant(posts.map(p => ({ ...p, text: p.record?.text || '' })), query).posts;
  const engagement = p => (p.likeCount || 0) + 2 * (p.repostCount || 0) + (p.replyCount || 0) + (p.quoteCount || 0);
  return relevant.filter(p => p.replyCount || p.repostCount || p.quoteCount).sort((a, b) => engagement(b) - engagement(a)).slice(0, 20);
}
export function blueskySearch(query) {
  return cached(`bsky:v4:${query}`, 15 * 60_000, async () => {
    const params = new URLSearchParams({ q: query, limit: '100', sort: 'latest' });
    const data = await blueskyGet(`https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?${params}`);
    const posts = data.posts || [];
    const authors = new Map(posts.map(p => [p.uri, p.author?.handle]));
    const selected = selectBlueskyCandidates(posts, query);
    const relations = new Map();
    for (const post of selected) relations.set(post.uri, await blueskyRelations(post));
    return posts.map(p => ({
      platform: 'Bluesky', text: p.record?.text || '', author: p.author?.handle,
      externalTitle: p.embed?.external?.title || p.record?.embed?.external?.title,
      authorUrl: `https://bsky.app/profile/${encodeURIComponent(p.author?.handle || p.author?.did)}`,
      url: `https://bsky.app/profile/${encodeURIComponent(p.author?.handle || p.author?.did)}/post/${p.uri.split('/').pop()}`,
      publishedAt: Date.parse(p.record?.createdAt || p.indexedAt),
      engagement: (p.likeCount || 0) + 2 * (p.repostCount || 0) + (p.replyCount || 0),
      replyTo: authors.get(p.record?.reply?.parent?.uri),
      relations: relations.get(p.uri) || [],
    })).filter(p => p.author && Number.isFinite(p.publishedAt));
  });
}

/** Postingan publik Mastodon berdasarkan hashtag. */
export function mastodonTag(tag, limit = 40) {
  const clean = String(tag).replace(/[^a-zA-Z0-9_]/g, "").toLowerCase();
  if (!clean) return Promise.resolve([]);
  return cached(`md:${clean}`, 10 * 60_000, async () => {
    const data = await getJSON(`https://mastodon.social/api/v1/timelines/tag/${clean}?limit=${limit}`);
    if (!Array.isArray(data)) return [];
    return data.map((p) => ({
      platform: "Mastodon",
      text: stripHtml(p.content).slice(0, 400),
      author: p.account?.acct,
      mentions: (p.mentions || []).map(m => m.acct).filter(Boolean),
      authorName: p.account?.display_name,
      authorUrl: p.account?.url,
      accountCreated: Date.parse(p.account?.created_at),
      followers: p.account?.followers_count ?? null,
      isBot: Boolean(p.account?.bot),
      url: p.url,
      publishedAt: Date.parse(p.created_at),
      engagement: (p.favourites_count || 0) + 2 * (p.reblogs_count || 0) + (p.replies_count || 0),
    }));
  });
}

/** X/Twitter recent search — aktif hanya jika X_BEARER_TOKEN tersedia (API berbayar). */
export function xRecentSearch(query) {
  const token = process.env.X_BEARER_TOKEN;
  if (!token) return Promise.resolve(null);
  return cached(`x:${query}`, 15 * 60_000, async () => {
    const q = `${query} -is:retweet`;
    const data = await getJSON(
      `https://api.twitter.com/2/tweets/search/recent?max_results=100&tweet.fields=created_at,public_metrics,lang,author_id&expansions=author_id&user.fields=created_at,public_metrics,username&query=${encodeURIComponent(q)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const users = new Map((data.includes?.users || []).map((u) => [u.id, u]));
    return (data.data || []).map((t) => ({
      platform: "X",
      text: t.text,
      author: users.get(t.author_id)?.username,
      authorUrl: users.get(t.author_id) ? `https://x.com/${users.get(t.author_id).username}` : undefined,
      accountCreated: Date.parse(users.get(t.author_id)?.created_at),
      followers: users.get(t.author_id)?.public_metrics?.followers_count ?? null,
      url: `https://x.com/i/web/status/${t.id}`,
      publishedAt: Date.parse(t.created_at),
      engagement:
        (t.public_metrics?.like_count || 0) + 2 * (t.public_metrics?.retweet_count || 0) + (t.public_metrics?.reply_count || 0),
    }));
  });
}

/**
 * Threads keyword search (API resmi Meta) — aktif hanya jika THREADS_ACCESS_TOKEN tersedia.
 * Butuh aplikasi Meta dengan izin threads_keyword_search.
 */
export function threadsSearch(query) {
  const token = process.env.THREADS_ACCESS_TOKEN;
  if (process.env.THREADS_ENABLED !== "1" || !token) return Promise.resolve(null);
  return cached(`th:${query}`, 15 * 60_000, async () => {
    const data = await getJSON(
      `https://graph.threads.net/v1.0/keyword_search?q=${encodeURIComponent(query)}&search_type=RECENT&fields=id,text,timestamp,username,permalink,like_count,reply_count,repost_count&access_token=${encodeURIComponent(token)}`
    );
    return (data.data || []).map((t) => ({
      platform: "Threads",
      text: t.text || "",
      author: t.username,
      authorUrl: t.username ? `https://www.threads.net/@${t.username}` : undefined,
      url: t.permalink,
      publishedAt: Date.parse(t.timestamp),
      engagement: (t.like_count || 0) + 2 * (t.repost_count || 0) + (t.reply_count || 0),
    }));
  });
}

// Platform yang dicari lewat "dork" site:domain di Google News RSS (gratis, tanpa token).
export const DORK_SITES = [
  { site: "x.com", platform: "X/Twitter" },
  { site: "threads.com", platform: "Threads" },
  { site: "instagram.com", platform: "Instagram" },
  { site: "facebook.com", platform: "Facebook" },
  { site: "tiktok.com", platform: "TikTok" },
  { site: "youtube.com", platform: "YouTube" },
  { site: "reddit.com", platform: "Reddit" },
];

/**
 * Cari postingan publik media sosial via dork `site:x.com <kata kunci>` di Google News RSS.
 * Mengembalikan teks postingan, waktu, dan link (link membuka postingan aslinya).
 * Catatan: nama akun tidak tersedia di RSS; buka link untuk melihat pengunggahnya.
 */
export async function socialDork(query, { when = "7d", sites = DORK_SITES } = {}) {
  const results = await Promise.allSettled(
    sites.map(async ({ site, platform }) => {
      const items = await googleNews(`site:${site} ${query}`, { when });
      return items.map((n) => {
        // Judul berformat "<isi postingan> - X" atau "<nama> on Instagram: "...""
        let text = n.title.replace(/\s+-\s+(X|Threads|Instagram|Facebook|TikTok|YouTube|Reddit)$/i, "");
        let author;
        const ig = text.match(/^(.{1,60}?) on (Instagram|Threads|Facebook|TikTok|X)\s*:\s*["“]?([\s\S]*?)["”]?$/i);
        if (ig) { author = ig[1].trim(); text = ig[3]; }
        const tt = text.match(/^(.*?)\s+\|\s+TikTok$/i);
        if (tt) text = tt[1];
        // Lewati judul halaman profil/akun (mis. "Meta AI (@meta.ai)") — bukan postingan.
        if (text.length < 20 || /^[^.!?]{0,60}\(@[\w.]+\)\s*$/.test(text)) return null;
        return {
          platform,
          text,
          author,
          url: n.link,
          publishedAt: n.publishedAt,
          engagement: 0,
          via: "google-dork",
        };
      }).filter(Boolean);
    })
  );
  const posts = [];
  const errors = [];
  results.forEach((r, i) => (r.status === "fulfilled" ? posts.push(...r.value) : errors.push(`${sites[i].platform}: ${r.reason.message}`)));
  return { posts, errors };
}

/**
 * Sinyal "keriuhan netizen" dari berita yang membahas reaksi media sosial
 * (viral, netizen, trending, warganet) — proxy gratis karena API X/TikTok berbayar.
 */
export async function socialEchoNews(query) {
  const items = await googleNews(`${query} (viral OR netizen OR warganet OR trending OR medsos OR "media sosial")`, {
    when: "7d",
  });
  return items.map((n) => ({
    platform: "Berita soal medsos",
    text: n.title,
    url: n.link,
    author: n.source,
    publishedAt: n.publishedAt,
    engagement: 0,
  }));
}
