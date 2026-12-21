import './lib/log-redactor.js';
import { bpsDomains, redditSearch, youtubeSearch } from "./lib/optional-apis.js";
import { createScheduler } from "./lib/scheduler.js";
import { refreshedGovernmentCommodities } from "./lib/government-commodities.js";
import { civicMonitor } from "./lib/civic-monitor.js";
import { canWrite, mutatingMethod } from "./lib/access.js";
import { publicData, publicMarketData } from "./lib/privacy.js";
import { createRateLimiter } from "./lib/rate-limit.js";
import { createPublicSnapshotStore } from "./lib/public-snapshot.js";
import { loadPublicCurated, sanitizePublicCurated, curatedProjectionReport } from "./lib/public-curated.js";
import { fetchPublicNews, sanitizePublicNews } from "./lib/public-news-snapshot.js";
import { createOnlineDispatcher, readOnlineSnapshot } from "./lib/online-dispatch.js";
import { readDispatcherSnapshot } from "./lib/cron-dispatcher.js";
import { timingSafeEqual } from "node:crypto";
import {storageDriver, sharedMongoStorage, createFileStorage} from "./lib/storage/index.js";
import { listCivicIncidents } from "./lib/civic-incidents.js";
import "./lib/env.js";
import { readFoodHistoryAsync } from "./lib/food-history.js";
import { housingPlan, calculateHousing } from "./lib/housing.js";
import { createRadarStore } from "./lib/issue-radar.js";
import { listEvents, getEvent } from "./lib/events.js";
import { createScenarioStore, evaluateIndicators } from "./lib/scenario-forecasts.js";
import { scenarioObservations } from "./lib/scenario-observations.js";
import { ihsgChart } from "./lib/ihsg-chart.js";
import { recordedStockCandles } from "./lib/stock-observations.js";
import { recordProjection, evaluateAsset, reportProjection, pendingAssets } from "./lib/projection-report.js";
import { jisdor, compareRates } from "./lib/jisdor.js";
import { readAccountsAsync, mutateAccountsAsync } from './lib/watched-accounts.js';
import { readEvidenceAsync, mutateEvidenceAsync, comparisons, foodClaims } from './lib/citizen-evidence.js';
import { policyFeed } from "./lib/policy-feed.js";
import { extractArticle } from "./lib/article-extract.js";
import { eventStudy } from "./lib/event-study.js";
import { saveSocialSnapshot, marketCorrelation } from "./lib/social-market.js";
import { socialInsights } from "./lib/social-insights.js";
import { socialNetwork } from "./lib/sna.js";
import { prepareAudience, foodRelevant, sampleBuzz } from "./lib/social-audience.js";
import { foodFairPrices } from './lib/food-fair.js';
// Dukun Finance — server HTTP tanpa framework (Node >= 20).
// Jalankan: npm start  → buka http://localhost:3000
import http from "node:http";
import { gzip } from "node:zlib";
import { promisify } from "node:util";
const gzipAsync = promisify(gzip);
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  normalizeStockSymbol, yahooHistory, resolveCoin, coinHistory, coinMarkets,
  googleNews, curatedNews, coinTrending, sbnYield, mastodonTag, blueskySearch, xRecentSearch, threadsSearch, socialDork, socialEchoNews,
} from "./lib/sources.js";
import { stockHistory, stockSnapshot, patternHistory } from "./lib/idx.js";
import { cryptoQuote } from "./lib/quotes.js";
import { sectorPerformance, ihsgContext } from "./lib/market-context.js";
import { aggregate, buzz, politicalItems } from "./lib/sentiment.js";
import { predict, macroScore } from "./lib/model.js";
import { traceOrigins, parseImported } from "./lib/origin.js";
import { scan, analyzeContract, tickers as gateTickers } from "./lib/futures.js";
import { scanStocks, analyzeStock } from "./lib/stocksignals.js";
import { handleChat } from "./lib/chat.js";
import { treasury10y } from "./lib/treasury.js";
import { forexRates, forexHistory, forexPrediction } from "./lib/forex.js";
import { newsFeed, isMarketNews } from "./lib/news.js";
import { impactMap } from "./lib/impact.js";
import { getNewsItem, historicalNews, searchNews } from "./lib/news-store.js";
import { provinces, cities, foodPrices, commodities, foodImpact, compareFood } from "./lib/pangan.js";
import { regionalFood } from "./lib/regional-food.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, "public");
const WEB_DIST = path.join(here, "web", "dist");
const PORT = Number(process.env.PORT || 3210);

// ------------------------------------------------------------------ helper

const pctChange = (points, back) => {
  if (!points || points.length <= back) return NaN;
  const a = points[points.length - 1 - back].close;
  const b = points[points.length - 1].close;
  return b / a - 1;
};

const settle = async (p, fallback = null) => {
  try {
    return await p;
  } catch (e) {
    return { __error: e.message, ...(fallback || {}) };
  }
};

function quote(h) {
  if (!h || h.__error || !h.points?.length) return { error: h?.__error || "tidak ada data" };
  const pts = h.points;
  return {
    symbol: h.symbol,
    name: h.name,
    currency: h.currency,
    price: pts[pts.length - 1].close,
    change1d: pctChange(pts, 1) * 100,
    change1w: pctChange(pts, 5) * 100,
    spark: pts.slice(-30).map((p) => p.close),
    lastUpdate: h.lastUpdate,
    source: h.source,
    sourceDate: h.sourceDate,
    ...(Number(h.previousClose) > 0 ? { change1d: (pts.at(-1).close / h.previousClose - 1) * 100 } : {}),
  };
}

// ------------------------------------------------------------------ media sosial

/** Kumpulkan postingan dari semua sumber medsos yang tersedia. */
async function collectSocial(query, { hashtag } = {}) {
  const [dork, masto, bluesky, x, threads, echo, reddit, youtube] = await Promise.all([
    settle(socialDork(query), { posts: [], errors: [] }),
    settle(mastodonTag(hashtag || query.replace(/\s+/g, ""))),
    settle(blueskySearch(query)),
    settle(xRecentSearch(query)),
    process.env.THREADS_ENABLED === "1" ? settle(threadsSearch(query)) : Promise.resolve(null),
    settle(socialEchoNews(query)),
    settle(redditSearch(query)),
    settle(youtubeSearch(query)),
  ]);
  const arr = (v) => (Array.isArray(v) ? v : []);
  // Judul Google News bukan postingan dan tidak boleh dihitung sebagai percakapan.
  const posts = [...arr(masto), ...arr(bluesky), ...arr(x), ...arr(threads), ...arr(reddit)];
  const sources = {
    "Google dork (X, Threads, IG, FB, TikTok, YouTube, Reddit)": dork.__error ? `gagal: ${dork.__error}` : `${arr(dork.posts).length} judul berita (tidak dihitung sebagai postingan)`,
    Mastodon: masto?.__error ? `gagal: ${masto.__error}` : `${arr(masto).length} postingan`,
    Bluesky: bluesky?.__error ? `gagal: ${bluesky.__error}` : `${arr(bluesky).length} postingan`,
    Reddit: reddit === null ? "butuh kunci API" : reddit?.__error ? `gagal: ${reddit.__error}` : `${arr(reddit).length} postingan`,
    YouTube: youtube === null ? "butuh kunci API" : youtube?.__error ? `gagal: ${youtube.__error}` : `${arr(youtube).length} video (tidak dihitung sebagai postingan)`,
    "X API": x === null ? "nonaktif (isi X_BEARER_TOKEN)" : x?.__error ? `gagal: ${x.__error}` : `${arr(x).length} postingan`,
    "Threads API": threads === null ? "belum dianalisis (menunggu akses API)" : threads?.__error ? `gagal: ${threads.__error}` : `${arr(threads).length} postingan`,
  };
  return { posts, echo: arr(echo), sources };
}

function analyzeSocial(posts, echo = [], query = '') {
  const relevant = foodRelevant(posts, query);
  const prepared = prepareAudience(relevant.posts);
  const allPosts = prepared.posts;
  posts = allPosts.filter(p => p.accountType === 'warga');
  const mediaPosts = allPosts.filter(p => p.accountType === 'media');
  const sentiment = aggregate(posts, { halfLifeHours: 18, textOf: (p) => p.text, weightOf: (p) => 1 + Math.log10(1 + (p.engagement || 0)) });
  const b = sampleBuzz(posts, buzz);
  const origins = traceOrigins(posts);
  const mediaSentiment = aggregate(mediaPosts, { textOf: p => p.text });
  const accounts = group => new Set(group.filter(p => p.author).map(p => `${p.platform}:${p.author.toLowerCase()}`)).size;

  // Tren per hari per platform (7 hari).
  const days = [];
  for (let i = 6; i >= 0; i--) days.push(new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10));
  const platforms = [...new Set(posts.map((p) => p.platform))];
  const trend = {
    days,
    series: platforms.map((pl) => ({
      platform: pl,
      counts: days.map((d) => posts.filter((p) => p.platform === pl && new Date(p.publishedAt).toISOString().slice(0, 10) === d).length),
    })),
  };
  const byPlatform = platforms.map((pl) => {
    const ps = posts.filter((p) => p.platform === pl);
    const agg = aggregate(ps, { textOf: (p) => p.text });
    return { platform: pl, count: ps.length, sentiment: agg.score, positive: agg.positive, negative: agg.negative };
  });

  // Tidak menyimpulkan dampak pasar tanpa pengujian korelasi dan sampel memadai.
  const impact = "Hubungan dengan pergerakan harga belum diuji; sentimen tidak membuktikan sebab-akibat.";
  const dir = "netral";

  const network = socialNetwork(allPosts);
  const insights = socialInsights(allPosts, network, origins);
  return {
    insights,
    sentiment: { score: sentiment.score, confidence: sentiment.confidence, positive: sentiment.positive, negative: sentiment.negative, count: sentiment.count },
    buzz: b,
    impact,
    impactDirection: dir,
    trend,
    byPlatform,
    network,
    audiences: {
      warga: { accounts: accounts(posts), sentiment: { score: sentiment.score, count: sentiment.count }, buzz: b },
      media: { accounts: accounts(mediaPosts), sentiment: { score: mediaSentiment.score, count: mediaSentiment.count }, buzz: sampleBuzz(mediaPosts, buzz) },
      duplicatesRemoved: prepared.duplicates,
      relevanceRemoved: relevant.removed,
    },
    origins,
    posts: allPosts.slice(0, 200),
    echo: echo.slice(0, 15),
  };
}

// ------------------------------------------------------------------ makro

async function macroContext(assetClass) {
  if (assetClass === "crypto") {
    const [ndx, dxy, tnx] = await Promise.all([
      settle(yahooHistory("^IXIC", "6mo")),
      settle(yahooHistory("DX-Y.NYB", "6mo")),
      settle(yahooHistory("^TNX", "6mo")),
    ]);
    const tnxPts = tnx.points;
    return macroScore([
      { name: "Nasdaq 5 hari", change: pctChange(ndx.points, 5), sensitivity: 10, display: pctChange(ndx.points, 5) * 100, unit: "%" },
      { name: "Indeks Dolar (DXY) 5 hari", change: pctChange(dxy.points, 5), sensitivity: -15, display: pctChange(dxy.points, 5) * 100, unit: "%" },
      {
        name: "Yield US 10Y 5 hari",
        change: tnxPts ? tnxPts.at(-1).close - tnxPts.at(-6).close : NaN,
        sensitivity: -2,
        display: tnxPts ? tnxPts.at(-1).close - tnxPts.at(-6).close : NaN,
        unit: " poin",
      },
    ]);
  }
  const [idr, tnx, sbn, jkse] = await Promise.all([
    settle(yahooHistory("IDR=X", "6mo")),
    settle(yahooHistory("^TNX", "6mo")),
    settle(sbnYield()),
    settle(stockHistory("^JKSE", "6mo")),
  ]);
  const tnxPts = tnx.points;
  const sbnChange = sbn?.value != null && sbn?.previous != null ? sbn.value - sbn.previous : NaN;
  const m = macroScore([
    { name: "USD/IDR 5 hari (rupiah melemah = negatif)", change: pctChange(idr.points, 5), sensitivity: -15, display: pctChange(idr.points, 5) * 100, unit: "%", weight: 1.3 },
    { name: "Yield US 10Y 5 hari", change: tnxPts ? tnxPts.at(-1).close - tnxPts.at(-6).close : NaN, sensitivity: -2, display: tnxPts ? tnxPts.at(-1).close - tnxPts.at(-6).close : NaN, unit: " poin" },
    { name: "Yield SBN 10Y (perubahan dari berita)", change: sbnChange, sensitivity: -2, display: sbnChange, unit: " poin" },
    { name: "IHSG 5 hari", change: pctChange(jkse.points, 5), sensitivity: 8, display: pctChange(jkse.points, 5) * 100, unit: "%", weight: 0.7 },
  ]);
  m.sbn = sbn?.__error ? { value: null, source: sbn.__error } : sbn;
  return m;
}

// ------------------------------------------------------------------ handlers

async function politicalNews() {
  const curated = await curatedNews();
  const scored = aggregate(politicalItems(curated.items));
  const groups = {};
  for (const item of scored.items) for (const name of item.tokoh) {
    const group = groups[name] ||= { jumlah: 0, total: 0 };
    group.jumlah++; group.total += item.sentiment;
  }
  const perTokoh = Object.fromEntries(Object.entries(groups).map(([name, group]) => [name, { jumlah: group.jumlah, sentimen: group.total / group.jumlah }]));
  const now = Date.now();
  return { items: scored.items, ringkasan: { perTokoh, jumlah24Jam: scored.items.filter((item) => item.publishedAt <= now && item.publishedAt >= now - 86400_000).length, berdampakTinggi: scored.items.filter((item) => item.highImpact.length) }, score: scored.score, confidence: scored.confidence, errors: curated.errors };
}

async function overview() {
  const [jkse, lq45, idr, tnx, sbn, gold, markets, news, biRate] = await Promise.all([
    settle(stockHistory("^JKSE", "3mo")),
    settle(stockHistory("^JKLQ45", "3mo")),
    settle(forexRates()),
    settle(treasury10y()),
    settle(sbnYield()),
    settle(coinHistory("pax-gold", 90)),
    settle(coinMarkets(100, 1)),
    settle(curatedNews()),
    settle(jisdor()),
  ]);
  const newsArr = news.items || [];
  const sent = aggregate(newsArr.filter(isMarketNews));
  const usd = idr?.rates?.find(x => x.pair === "USDIDR");
  return {
    tickers: [
      { key: "IHSG", ...quote(jkse) },
      { key: "LQ45", ...quote(lq45) },
      { key: "USD/IDR", price: usd?.rate ?? null, change1d: usd?.change1d ?? null, sourceDate: usd?.date, note: usd?.source, jisdor: biRate?.value ? biRate : null, rateComparison: compareRates(usd, biRate), ...(usd ? {} : { error: "Kurs belum tersedia" }) },
      { key: "US 10Y", ...quote(tnx) },
      { key: "SBN 10Y", price: sbn?.value ?? null, previous: sbn?.previous ?? null, note: sbn?.source, sourceDate: sbn?.date },
      { key: "Emas", ...quote({ ...gold, source: "CoinGecko PAXG · proksi token emas" }) },
      { key: "Bitcoin", ...cryptoQuote(markets, "bitcoin") },
      { key: "Ethereum", ...cryptoQuote(markets, "ethereum") },
    ],
    marketNews: { score: sent.score, errors: news.errors || [], breaking: sent.breaking.slice(0, 3), items: sent.items.slice(0, 25) },
    generatedAt: Date.now(),
  };
}

async function predictAsset(kind, input, { readOnly = false } = {}) {
  let history;
  let display;
  let newsQueries;
  let socialQuery;
  let hashtag;
  if (kind === "stock") {
    const symbol = normalizeStockSymbol(input);
    history = await stockHistory(symbol, "1y");
    const code = symbol.replace(".JK", "").replace("^JKSE", "IHSG").replace("^JKLQ45", "LQ45");
    display = { symbol, code, name: history.name, currency: history.currency };
    const shortName = String(history.name || "").replace(/^PT\.?\s*/i, "").replace(/\s*(Tbk\.?|\(Persero\)).*$/i, "").trim();
    newsQueries = code === "IHSG" || code === "LQ45"
      ? [["IHSG", "id"], ["bursa saham Indonesia", "id"], ["Indonesia stocks", "en"]]
      : [[`saham ${code}`, "id"], [shortName && shortName !== code ? `"${shortName}"` : code, "id"]];
    socialQuery = code === "IHSG" || code === "LQ45" ? "IHSG" : code;
    hashtag = code;
  } else {
    const coin = await resolveCoin(input);
    history = await coinHistory(coin.id, 365);
    display = { symbol: coin.symbol, code: coin.symbol, name: coin.name, currency: "USD", coinId: coin.id };
    newsQueries = [[coin.name, "en"], [`${coin.name} kripto`, "id"]];
    socialQuery = coin.name;
    hashtag = coin.name.replace(/\s+/g, "");
  }

  const [newsLists, social, macro, politik] = await Promise.all([
    Promise.all(newsQueries.map(([q, lang]) => settle(googleNews(q, { lang, when: "7d" })))),
    collectSocial(socialQuery, { hashtag }),
    macroContext(kind),
    kind === "stock" && display.symbol === "^JKSE" ? politicalNews() : null,
  ]);
  // Gabungkan berita & buang duplikat judul.
  const seen = new Set();
  const newsItems = newsLists
    .filter(Array.isArray)
    .flat()
    .filter((n) => n.title && !seen.has(n.title.toLowerCase()) && seen.add(n.title.toLowerCase()));
  const news = aggregate(newsItems, { halfLifeHours: 24 });
  const socialAnalysis = analyzeSocial(social.posts, social.echo, socialQuery);
  socialAnalysis.sources = social.sources;

  const prediction = predict(history.points, {
    assetClass: kind === "stock" ? "stock" : "crypto",
    news,
    social: socialAnalysis,
    macro,
    politik,
  });

  const reportKey = kind === "crypto" ? display.coinId : display.code;
  if (!readOnly) {
    await evaluateAsset(kind, reportKey, history.points);
    await recordProjection(kind, reportKey, prediction, history.points, history.source || (kind === "crypto" ? "CoinGecko" : "Yahoo Finance"));
  }
  return {
    asset: display,
    sources: [{ name: history.source || (kind === "crypto" ? "CoinGecko" : "Yahoo Finance"), date: history.sourceDate || history.lastUpdate }],
    history: history.points.slice(-180).map((p) => ({ t: p.t, close: p.close })),
    recordedCandles: kind === "stock" && display.code !== "IHSG" ? await recordedStockCandles(display.code) : [],
    prediction,
    news: { score: news.score, confidence: news.confidence, positive: news.positive, negative: news.negative, breaking: news.breaking.slice(0, 5), items: news.items.slice(0, 40) },
    social: socialAnalysis,
    macro,
    generatedAt: Date.now(),
  };
}

async function socialSearch(q) {
  const s = await collectSocial(q);
  const a = analyzeSocial(s.posts, s.echo, q);
  a.sources = s.sources;
  a.query = q;
  const warga = a.posts.filter(p => p.accountType === 'warga');
  const sourcesAvailable = [s.sources.Bluesky, s.sources.Mastodon].some(status => status && !status.startsWith('gagal:'));
  const snapshots = sourcesAvailable ? await saveSocialSnapshot(q, warga, a.sentiment.count ? a.sentiment.score : null).catch(() => []) : []; 
  a.marketCorrelation = { results: [], snapshots: snapshots.length, status: 'Belum cukup data: diperlukan minimal 30 hari observasi berpasangan.' };
  // Hanya topik yang dipetakan eksplisit ke aset; jangan menganggap nama bebas sebagai ticker.
  const assets = { ihsg: ['stock','IHSG'], bbca: ['stock','BBCA'], btc: ['crypto','bitcoin'], bitcoin: ['crypto','bitcoin'] };
  const asset = assets[q.trim().toLowerCase()];
  if (!asset) a.marketCorrelation.status = 'Belum ada pemetaan aset untuk topik ini.';
  else if (snapshots.length >= 30) {
    const history = await settle(asset[0] === 'stock' ? stockHistory(asset[1], '1y') : coinHistory(asset[1], 365));
    if (history?.points) {
      a.marketCorrelation.results = marketCorrelation(snapshots, history.points);
      a.marketCorrelation.status = a.marketCorrelation.results.length ? 'Hubungan signifikan dalam sampel observasi.' : 'Tidak ditemukan hubungan signifikan atau pasangan hari kurang dari 30.';
      a.marketCorrelation.source = history.source || 'CoinGecko';
    } else a.marketCorrelation.status = 'Riwayat harga belum tersedia.';
  }
  return a;
}

async function pangan(params) {
  const items = await foodPrices({ provinceId: params.get("province") || "", cityId: params.get("city") || "", level: params.get("level") || 3 });
  return { items, sources: [{name:"Badan Pangan Nasional", status:"tersedia"}, {name:"PIHPS", status:"belum tersedia"}, {name:"SISKAPERBAPO", status:"belum tersedia"}], impact: foodImpact(items), generatedAt: Date.now() };
}

/** Data panel bubble: 100 koin teratas + penanda trending & ketersediaan futures. */
async function bubbles() {
  const [markets, trending, tk] = await Promise.all([coinMarkets(100, 1), settle(coinTrending()), settle(gateTickers())]);
  const trend = new Map((Array.isArray(trending) ? trending : []).map((t) => [t.id, t.rank]));
  const perps = new Set((Array.isArray(tk) ? tk : []).map((t) => t.contract.replace(/_USDT$/, "")));
  return {
    coins: markets.map((c) => ({
      id: c.id,
      symbol: c.symbol.toUpperCase(),
      name: c.name,
      image: c.image,
      price: c.current_price,
      marketCap: c.market_cap,
      volume: c.total_volume,
      rank: c.market_cap_rank,
      change: {
        "1h": c.price_change_percentage_1h_in_currency,
        "24h": c.price_change_percentage_24h,
        "7d": c.price_change_percentage_7d_in_currency,
        "30d": c.price_change_percentage_30d_in_currency,
      },
      trendingRank: trend.get(c.id) ?? null,
      hasPerp: perps.has(c.symbol.toUpperCase()),
    })),
    trending: Array.isArray(trending) ? trending : [],
    generatedAt: Date.now(),
  };
}

// ------------------------------------------------------------------ router

const scenarioStore = createScenarioStore(path.resolve("data/scenario-forecasts.json"));
async function radarBluesky(query) {
  // Search only; do not expand each post into costly thread/repost requests.
  const params = new URLSearchParams({q:query, limit:'100', sort:'latest'});
  const response = await fetch(`https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?${params}`, {signal:AbortSignal.timeout(10000),headers:{'User-Agent':'DukunFinance/1.0 (public issue radar)'}});
  if (!response.ok) throw new Error(`Bluesky HTTP ${response.status}`);
  const data = await response.json();
  return (data.posts || []).map(p=>({platform:'Bluesky',text:p.record?.text || '',publishedAt:Date.parse(p.record?.createdAt || p.indexedAt)}));
}
const issueRadar = createRadarStore(path.resolve(".cache/issue-radar.json"), { news:newsFeed, evidence:readEvidenceAsync, events:listEvents, mastodon:mastodonTag, bluesky:radarBluesky });
const refreshRadar = () => issueRadar.refresh();
// Daily collection after 06:00 Jakarta; the same-day snapshot survives restarts.
async function scheduleRadar() { const radar = await issueRadar.get(); const now = Date.now(), jakarta = new Date(now + 7*3600000); if (radar.day === jakarta.toISOString().slice(0,10)) return {schedulerStatus:'hari ini sudah diperbarui'}; if (jakarta.getUTCHours() < 6) return {schedulerStatus:'menunggu 06.00 WIB'}; await refreshRadar(); return {schedulerStatus:'hari ini sudah diperbarui'}; }
const scheduler = createScheduler([
 {name:'kripto', interval:180000, fn:()=>coinMarkets()},
 {name:'futures', interval:180000, fn:()=>gateTickers()},
 {name:'saham', interval:600000, marketOnly:true, fn:async()=>{await stockSnapshot();const history=await stockHistory('^JKSE','1y');return {dataDate:history.sourceDate || null};}},
 {name:'berita', interval:600000, fn:()=>newsFeed()},
 {name:'medsos', interval:1800000, fn:async()=>{await mastodonTag('ekonomi');await blueskySearch('ekonomi');}},
 {name:'aparat', interval:3600000, fn:()=>civicMonitor()},
 {name:'jisdor', interval:3600000, fn:()=>jisdor()},
 {name:'pangan', interval:3600000, fn:()=>foodPrices()},
 {name:'pangan-daerah', interval:3600000, fn:()=>regionalFood()},
 {name:'makro', interval:86400000, fn:async()=>{await treasury10y();await forexRates();await routes['GET /api/macro']();}},
 {name:'acuan-komoditas', interval:86400000, fn:()=>refreshedGovernmentCommodities()},
 {name:'radar', interval:3600000, fn:()=>scheduleRadar()},
], {stateFile:storageDriver() === 'file' ? path.resolve('.cache/scheduler-status.json') : undefined});
export const routes = {
  "GET /api/freshness": async () => ({items:storageDriver() === 'mongo' ? (await (await sharedMongoStorage()).get('scheduler_status','snapshot')) || scheduler.snapshot() : scheduler.snapshot(),note:"lastRun adalah waktu mulai tugas; oldestSource adalah cache tertua yang dipakai. Tanggal pengamatan sumber dapat lebih lama."}),
  "GET /api/issue-radar": () => issueRadar.get(),
  "POST /api/issue-radar/refresh": () => issueRadar.refresh(),
  "POST /api/issue-radar/candidate": (_p,body) => issueRadar.candidate(JSON.parse(body || "{}").id),
  "POST /api/issue-radar/approve": (_p,body) => { const input=JSON.parse(body || "{}"); return issueRadar.approve(input.id,input,scenarioStore); },
  "GET /api/civic-incidents": () => listCivicIncidents(),
  "GET /api/bps/domains": () => bpsDomains(),
  "GET /api/civic-monitor": () => civicMonitor(),
  "GET /api/scenario-forecasts": () => scenarioStore.list(),
  "GET /api/scenario-forecasts/indicators": async () => { const [archive, observations] = await Promise.all([scenarioStore.list(), scenarioObservations()]); return { observations, items:archive.items.map(row => ({ id:row.id, topicId:row.topicId, indicators:evaluateIndicators(row.indicators, observations).map(i => i.kind === 'manual' && row.manualObservations?.[i.id] ? { ...i, ...row.manualObservations[i.id], observation:row.manualObservations[i.id] } : i) })) }; },
  "POST /api/scenario-forecasts": (_p, body) => scenarioStore.create(JSON.parse(body || "{}")),
  "POST /api/scenario-forecasts/observe": (_p, body) => scenarioStore.observe(JSON.parse(body || "{}")),
  "POST /api/scenario-forecasts/resolve": (_p, body) => scenarioStore.resolve(JSON.parse(body || "{}")),
  "GET /api/policy/feed": () => policyFeed(),
  "GET /api/overview": () => overview(),
  "GET /api/jisdor": () => jisdor(),
  "GET /api/stocks/list": async () => ({ source: "Pasardana", items: (await stockSnapshot()).map(({Code, Name, NewSectorName, Last, PrevClosingPrice, AdjustedOpenPrice, AdjustedHighPrice, AdjustedLowPrice, Volume, Frequency, Value, OneDay, OneWeek, OneMonth, Ytd, OneYear, Per, Pbr, Roe, Capitalization, FreeFloatPct, BetaOneYear, AdjustedAnnualHighPrice, AdjustedAnnualLowPrice, LastDate}) => ({Code, Name, NewSectorName, Last, PrevClosingPrice, AdjustedOpenPrice, AdjustedHighPrice, AdjustedLowPrice, Volume, Frequency, Value, OneDay, OneWeek, OneMonth, Ytd, OneYear, Per, Pbr, Roe, Capitalization, FreeFloatPct, BetaOneYear, AdjustedAnnualHighPrice, AdjustedAnnualLowPrice, LastDate})) }),
  "GET /api/stocks/pattern-history": async () => {
    const rows = await stockSnapshot();
    const codes = rows.filter(x => x.FreeFloatPct > 0 && x.FreeFloatPct < 10 && x.OneDay >= .05).sort((a,b) => b.OneDay-a.OneDay).slice(0,50).map(x => x.Code);
    return { items: await patternHistory(codes) };
  },
  "GET /api/stocks/sectors": async () => ({source:"Pasardana", items:sectorPerformance(await stockSnapshot())}),
  "GET /api/ihsg/chart": () => ihsgChart(),
  "GET /api/ihsg/context": async () => ihsgContext(await stockHistory("^JKSE", "2y")),
  "GET /api/macro": async () => {
    const items = JSON.parse(await fs.readFile(path.join(here, "data/makro.json"), "utf8"));
    const [rates, history, ust, sbn, dxy, biRate] = await Promise.all([settle(forexRates()), settle(forexHistory("USDIDR", 400)), settle(treasury10y()), settle(sbnYield()), settle(yahooHistory("DX-Y.NYB", "3mo")), settle(jisdor())]);
    const usd = rates.rates?.find(x => x.pair === "USDIDR");
    if (usd?.rate != null) {
      items.push({id:"usdidr",group:"Rupiah",label:`USD/IDR · ${usd.source?.includes("ECB") ? "kurs referensi ECB" : usd.source || "sumber belum tersedia"}`,value:usd.rate,previous:usd.change1d != null ? usd.rate / (1 + usd.change1d / 100) : null,change1d:usd.change1d,unit:"IDR",date:usd.date,source:usd.source,url:"https://www.frankfurter.app/"});
      const points = history.points || [];
      const last = points.at(-1);
      if (last) {
        const before = days => [...points].reverse().find(p => p.t <= last.t - days*86400000);
        const y = new Date(last.t).getUTCFullYear();
        const prevYear = [...points].reverse().find(p => p.t < Date.UTC(y,0,1));
        for (const [id,label,base] of [["usd1m","USD/IDR 1 bulan",before(30)],["usdytd","USD/IDR YTD",prevYear]]) items.push({id,group:"Rupiah",label,value:base?.close ? (last.close/base.close-1)*100 : null,previous:null,unit:"%",date:usd.date,source:usd.source,url:"https://www.frankfurter.app/"});
      }
    }
    items.push({id:"jisdor",group:"Rupiah",label:"USD/IDR · JISDOR BI",value:biRate.value ?? null,previous:null,unit:"IDR",date:biRate.date ?? null,source:biRate.source ?? "Bank Indonesia · JISDOR",url:biRate.url ?? "https://www.bi.go.id/id/statistik/informasi-kurs/jisdor/Default.aspx"});
    const rateComparison = compareRates(usd, biRate);
    if (Number.isFinite(ust.value)) { const item=items.find(x=>x.id==="ust10"); Object.assign(item,ust); delete item.verifiedAt; delete item.note; }
    for (const [id, h] of [["dxy",dxy]]) {
      const item=items.find(x=>x.id===id), q=quote(h);
      if (Number.isFinite(q.price)) { delete item.verifiedAt; Object.assign(item,{value:q.price,previous:h.points?.at(-2)?.close ?? null,date:h.sourceDate || (h.lastUpdate ? new Date(h.lastUpdate).toISOString().slice(0,10) : null),source:h.source || "Yahoo Finance",url:"https://finance.yahoo.com/"}); }
    }
    if (sbn.value != null && sbn.observations?.length) { const item=items.find(x=>x.id==="sbn10"); delete item.verifiedAt; Object.assign(item,{value:sbn.value,previous:sbn.previous,date:new Date(sbn.observations[0].at).toISOString().slice(0,10),source:sbn.source,url:null}); }
    const bi=items.find(x=>x.id==="bi"), fed=items.find(x=>x.id==="fed");
    items.push({id:"policySpread",group:"Suku bunga",label:"Selisih BI − Fed (titik tengah)",value:bi.value-fed.value,previous:null,unit:"poin persentase",date:`${bi.date} / ${fed.date}`,source:"BI dan Federal Reserve; perhitungan",url:bi.url});
    const sb=items.find(x=>x.id==="sbn10"), us=items.find(x=>x.id==="ust10");
    const nominalGrowth = (6741 / 6060 - 1) * 100;
    items.push({id:"nominalGdp",group:"Pertumbuhan dan utang",label:"PDB nominal · triwulan III, tahunan",value:nominalGrowth,previous:null,unit:"%",date:"2026-11-05",source:"BPS, PDB harga berlaku triwulan III 2026 dan 2025; perhitungan",url:"https://searchengine.web.bps.go.id/search?content=pressrelease&q=PDB"});
    items.push({id:"yieldSpread",group:"Yield",label:"Spread SBN 10Y − UST 10Y",value:sb.value != null && us.value != null ? sb.value-us.value : null,previous:null,unit:"poin persentase",date:sb.date && us.date ? `${sb.date} / ${us.date}` : null,source:sb.source && us.source ? `${sb.source} / ${us.source}; perhitungan` : null,url:null});
    return {items, rateComparison, note:"Sumber dan periode ditampilkan per indikator; UST dan kurs diperbarui otomatis, data manual mencantumkan tanggal pengecekan."};
  },
  "GET /api/stocks/snapshot": async () => ({
    sources: [{ name: "Pasardana" }],
    items: (await stockSnapshot()).map(x => ({ symbol: x.Code, name: x.Name, sector: x.NewSectorName, price: x.Last, previousClose: x.PrevClosingPrice, change1d: Number.isFinite(x.OneDay) ? x.OneDay * 100 : null, change1w: Number.isFinite(x.OneWeek) ? x.OneWeek * 100 : null, date: x.LastDate, volume: x.Volume, value: x.Value, beta: x.BetaOneYear, freeFloat: x.FreeFloatPct, per: x.Per, pbv: x.Pbr, roe: x.Roe, capitalization: x.Capitalization, change1m: x.OneMonth, ytd: x.Ytd, change1y: x.OneYear }))
  }),
  "GET /api/forex/rates": () => forexRates(),
  "GET /api/forex/history": (p) => forexHistory(p.get("pair") || "USDIDR", Number(p.get("days") || 365)),
  "GET /api/predict/forex": async (p) => {
    const result = await forexPrediction(p.get("pair") || "USDIDR");
    if (result.pair === "USDIDR" && result.prediction) { await evaluateAsset("forex", result.pair, result.history); await recordProjection("forex", result.pair, result.prediction, result.history, "Frankfurter · ECB"); }
    return result;
  },
  "GET /api/projection-report": async p => {
    const kind = p.get("kind"), raw = p.get("key") || "";
    if (!["stock", "crypto", "forex"].includes(kind) || !/^[a-zA-Z0-9.^-]{1,32}$/.test(raw)) { const error = new Error("Aset tidak dikenal"); error.status = 400; throw error; }
    const key = kind === "crypto" ? (await resolveCoin(raw)).id : raw.toUpperCase();
    return reportProjection(kind, key);
  },
  "GET /api/housing": () => housingPlan,
  "GET /api/housing/calculate": (p) => calculateHousing({ price: Number(p.get("price") ?? NaN), downPaymentPercent: Number(p.get("dp") ?? NaN), annualRatePercent: Number(p.get("rate") ?? NaN), years: Number(p.get("years") ?? NaN), income: Number(p.get("income") ?? NaN) }),
  "GET /api/events": async (p, _body, { privateAccess }) => {
    const id = p.get("id");
    if (!id) return { items: listEvents() };
    const item = getEvent(id, privateAccess ? await readEvidenceAsync() : []);
    if (!item) throw Object.assign(new Error("Peristiwa tidak ditemukan"), { status: 404 });
    return { item };
  },
  "GET /api/events/market-study": async (p) => {
    const item = getEvent(p.get("id") || "");
    if (!item) throw Object.assign(new Error("Peristiwa tidak ditemukan"), { status: 404 });
    const timestamp = Date.parse(item.eventAt || `${item.date}T12:00:00+07:00`);
    if (item.scheduled && Date.now() < timestamp) return {eventId:item.id, caveat:item.marketCaveat, series:["IHSG","USD/IDR","SBN 10Y"].map(name => ({name, source:null, results:[], measured:false, note:"Peristiwa belum berlangsung; belum ada observasi sesudahnya."}))};
    const [ihsg, forex] = await Promise.allSettled([stockHistory("^JKSE", "2y"), forexHistory("USDIDR", 400)]);
    return { eventId: item.id, caveat: item.marketCaveat, series: [
      { name: "IHSG", source: ihsg.status === "fulfilled" ? ihsg.value.source : "Pasardana", ...(ihsg.status === "fulfilled" ? eventStudy(ihsg.value.points || [], timestamp) : { results: [], measured: false, note: "Riwayat IHSG belum tersedia." }) },
      { name: "USD/IDR", source: "Frankfurter · ECB", ...(forex.status === "fulfilled" ? eventStudy(forex.value.points || [], timestamp) : { results: [], measured: false, note: "Riwayat kurs belum tersedia." }) },
      { name: "SBN 10Y", source: null, results: [], measured: false, note: "Riwayat yield harian yang memadai belum tersedia." },
    ] };
  },
  "GET /api/news/framing-text": async (p) => {
    const ids = [...new Set((p.get("ids") || "").split(",").filter(x => /^[a-f0-9]{20}$/.test(x)))].slice(0,10);
    const items = []; for (const id of ids) items.push(await extractArticle(id));
    return { items };
  },
  "GET /api/news/market-events": async () => {
    await newsFeed().catch(() => null); // Simpan umpan terbaru ke arsip disk sebelum membaca.
    const [items, ihsg, forex] = await Promise.all([historicalNews(), settle(stockHistory("^JKSE", "2y")), settle(forexHistory("USDIDR", 400))]);
    return { items: items.map(item => {
      const studies = [["IHSG", ihsg], ["USD/IDR", forex]].map(([name, data]) => ({ name, ...eventStudy(data.points || [], item.publishedAt) }));
      const significant = studies.flatMap(x => x.results.map(result => ({ asset: x.name, ...result })))[0] || null;
      return { id: item.id, title: item.title, source: item.source, publishedAt: item.publishedAt, measurable: studies.some(x => x.measured), significant };
    }) };
  },
  "GET /api/news/market-study": async (p) => {
    const item = await getNewsItem(p.get("id") || "");
    if (!item) return { error: "Berita tidak ditemukan dalam cache." };
    const [ihsg, forex] = await Promise.allSettled([stockHistory("^JKSE", "2y"), forexHistory("USDIDR", 400)]);
    return { item, series: [
      { name: "IHSG", source: ihsg.status === "fulfilled" ? ihsg.value.source : "Pasardana", ...(ihsg.status === "fulfilled" ? eventStudy(ihsg.value.points, item.publishedAt) : { results: [], note: "Riwayat IHSG belum tersedia." }) },
      { name: "USD/IDR", source: "Frankfurter · ECB", ...(forex.status === "fulfilled" ? eventStudy(forex.value.points, item.publishedAt) : { results: [], note: "Riwayat kurs belum tersedia." }) },
      { name: "SBN 10Y", source: null, results: [], note: "Riwayat yield harian yang memadai belum tersedia." },
    ] };
  },
  "GET /api/policy/market-study": async (p) => {
    const dates = { "sidang-2025-01-22": "2025-01-22", "apbn-2027": "2026-08-14", "ptbi-2026": "2026-11-27" };
    const date = dates[p.get("id")];
    if (!date) return { error: "Pidato tidak ditemukan." };
    const timestamp = Date.parse(`${date}T12:00:00+07:00`);
    const [ihsg, forex] = await Promise.allSettled([stockHistory("^JKSE", "2y"), forexHistory("USDIDR", 730)]);
    return { series: [
      { name: "IHSG", ...(ihsg.status === "fulfilled" ? eventStudy(ihsg.value.points || [], timestamp) : { results: [], note: "Riwayat IHSG belum tersedia." }) },
      { name: "USD/IDR", ...(forex.status === "fulfilled" ? eventStudy(forex.value.points || [], timestamp) : { results: [], note: "Riwayat kurs belum tersedia." }) },
      { name: "SBN 10Y", results: [], note: "Riwayat yield harian yang memadai belum tersedia." },
    ] };
  },
  "GET /api/news/impact": async (p) => impactMap({ title: (p.get("title") || "").slice(0, 2000), summary: (p.get("summary") || "").slice(0, 3000) }, await foodPrices().catch(() => [])),
  "GET /api/news/search": async (p) => ({ items: await searchNews(p.get("q") || "") }),
  "GET /api/news/item": async (p) => ({ item: await getNewsItem(p.get("id") || "") }),
  "GET /api/news": (p) => newsFeed({ asset: p.get("asset") || "" }),
  "GET /api/news/politik": () => politicalNews(),
  "GET /api/predict/stock": (p) => predictAsset("stock", p.get("symbol") || "IHSG"),
  "GET /api/predict/crypto": (p) => predictAsset("crypto", p.get("coin") || "bitcoin"),
  "GET /api/crypto/markets": () => coinMarkets(100),
  "GET /api/crypto/bubbles": () => bubbles(),
  "GET /api/futures/scan": async () => {
    const { details, pool, ...rest } = await scan(200);
    return { ...rest, setups: rest.setups.map(({ candles, ...r }) => r) };
  },
  "GET /api/futures/analyze": async (p) => {
    const base = String(p.get("coin") || "").trim().toUpperCase().replace(/[_/-]?USDTM?$/, "");
    if (!/^[A-Z0-9]{2,15}$/.test(base)) throw Object.assign(new Error("Simbol koin tidak valid"), { status: 400 });
    const tk = await gateTickers();
    if (!tk.some((t) => t.contract === `${base}_USDT`)) throw Object.assign(new Error(`${base} tidak punya kontrak USDT perpetual di Gate.io`), { status: 404 });
    return analyzeContract(`${base}_USDT`);
  },
  "GET /api/social": (p) => {
    const q = (p.get("q") || "").trim();
    if (!q) throw Object.assign(new Error("Parameter q wajib diisi"), { status: 400 });
    return socialSearch(q);
  },
  "GET /api/watched-accounts": async () => ({items:await readAccountsAsync()}),
  "POST /api/watched-accounts": async (_p, body) => ({items:await mutateAccountsAsync(JSON.parse(body || "{}"))}),
  "GET /api/citizen-evidence": async () => {
    const [official, regional, history] = await Promise.all([foodPrices().catch(() => []), regionalFood().catch(() => ({items:[]})), readFoodHistoryAsync(JSON.stringify({provinceId:"",cityId:"",level:"3"}))]);
    return {items:(await readEvidenceAsync({reveal:true})).map(item => ({...item, price:foodClaims(item)[0] || null, prices:foodClaims(item), comparisons:comparisons(item, official, regional.items, history)}))};
  },
  "POST /api/citizen-evidence": async (_p, body) => ({items:await mutateEvidenceAsync(JSON.parse(body || '{}'))}),
  "POST /api/social/import": (_p, body) => {
    const { raw, platform, query } = JSON.parse(body || "{}");
    const posts = parseImported(raw, platform || "Impor");
    if (!posts.length) throw Object.assign(new Error("Tidak ada postingan yang bisa dibaca"), { status: 400 });
    return analyzeSocial(posts, [], String(query || "").slice(0, 100));
  },
  "POST /api/chat": (_p, body, { writable }) => {
    const { message } = JSON.parse(body || "{}");
    return handleChat(message, { predictAsset: (kind, input) => predictAsset(kind, input, { readOnly: !writable }), socialSearch, overview, politicalNews });
  },
  "GET /api/pangan/history": async () => {
    const history = await readFoodHistoryAsync(JSON.stringify({ provinceId: '', cityId: '', level: '3' }));
    const cutoff = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    return { items: Object.fromEntries(Object.entries(history).map(([id, points]) => [id, Object.entries(points).filter(([date, value]) => date >= cutoff && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number(value) > 0).sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, value }))])) };
  },
  "GET /api/pangan/fair": () => foodFairPrices(),
  "GET /api/pangan/regional": () => regionalFood(),
  "GET /api/commodities": () => commodities(),
  "GET /api/stocks/signals/scan": () => scanStocks(),
  "GET /api/stocks/signals/analyze": (p) => analyzeStock(p.get("symbol") || "BBCA"),
  "GET /api/pangan/compare": (p) => compareFood(p.get("commodity")),
  "GET /api/pangan": (p) => pangan(p),
  "GET /api/pangan/provinces": () => provinces(),
  "GET /api/pangan/cities": (p) => cities(p.get("province") || ""),
};

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };

async function serveStatic(urlPath, res) {
  const rel = urlPath === "/" ? "index.html" : decodeURIComponent(urlPath).replace(/^\/+/, "");
  let root = PUBLIC;
  try { await fs.access(path.join(WEB_DIST, "index.html")); root = WEB_DIST; } catch {}
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch {
    if (root === WEB_DIST && !path.extname(rel)) {
      const data = await fs.readFile(path.join(root, "index.html"));
      res.writeHead(200, { "Content-Type": MIME[".html"] }).end(data);
    } else res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
  }
}

const rateFileStorage = createFileStorage();
const marketSnapshotPaths = ['/api/macro', '/api/stocks/snapshot'];
export function createNewsSnapshotStore(storage) {
  return createPublicSnapshotStore({storage,routes:{'/api/news':{maxAgeSeconds:1800,staleSeconds:86400,sanitize:sanitizePublicNews}}});
}
export async function refreshPublicNewsSnapshot(storage, load = fetchPublicNews) {
  const data = sanitizePublicNews(await load());
  if (!data.items.length) throw new Error('Feed publik kosong');
  return createNewsSnapshotStore(storage).put('/api/news',new URLSearchParams(),data);
}
const curatedSnapshotPath = '/api/curated-snapshot';
export function createCuratedSnapshotStore(storage) {
  return createPublicSnapshotStore({storage,routes:{[curatedSnapshotPath]:{maxAgeSeconds:3600,staleSeconds:86400,sanitize:sanitizePublicCurated}}});
}
export async function refreshCuratedSnapshot(storage) {
  return createCuratedSnapshotStore(storage).put(curatedSnapshotPath,new URLSearchParams(),await loadPublicCurated());
}
export function createMarketSnapshotStore(storage) {
  return createPublicSnapshotStore({storage,routes:Object.fromEntries(marketSnapshotPaths.map(route => [route, {
    maxAgeSeconds:route === '/api/macro' ? 86400 : 900,
    staleSeconds:86400,
    retainExpired:true,
    sanitize:value => publicMarketData(route,value),
  }]))});
}

// Hanya dipanggil penjadwal, tidak pernah sebagai fallback pada permintaan GET.
export async function refreshPublicMarketSnapshots(storage, handlers = routes) {
  const snapshots = createMarketSnapshotStore(storage);
  const result = {};
  for (const route of marketSnapshotPaths) {
    try {
      const value = await handlers[`GET ${route}`](new URLSearchParams());
      if (!Array.isArray(value?.items) || value.items.length === 0) throw new Error('Snapshot kosong');
      await snapshots.put(route,new URLSearchParams(),value);
      result[route] = true;
    } catch { result[route] = false; }
  }
  return result;
}

export async function handleRequest(req, res, { snapshotStorage } = {}) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const local = !process.env.VERCEL && canWrite(req.socket?.remoteAddress);
  const supplied = String(req.headers['x-admin-token'] || '');
  const configured = String(process.env.ADMIN_TOKEN || '');
  const matched = Boolean(configured && Buffer.byteLength(configured) === Buffer.byteLength(supplied) && timingSafeEqual(Buffer.from(configured), Buffer.from(supplied)));
  const writable = matched || local;
  const privateAccess = local;
  if (!local && mutatingMethod(req.method)) {
    try {
      const storage = storageDriver() === 'mongo' ? await sharedMongoStorage() : rateFileStorage;
      const address = process.env.VERCEL ? String(req.headers['x-vercel-forwarded-for'] || '').split(',')[0].trim() : req.socket?.remoteAddress;
      const result = await createRateLimiter({storage,key:configured})(address);
      if (!result.allowed) return res.writeHead(429, {'Content-Type':'application/json','Cache-Control':'no-store','Retry-After':String(result.retryAfter)}).end(JSON.stringify({error:'Terlalu banyak permintaan'}));
    } catch {
      return res.writeHead(503, {'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({error:'Layanan sementara tidak tersedia'}));
    }
  }
  if (!local && url.pathname === '/api/watched-accounts') return res.writeHead(404, {'Content-Type':'application/json'}).end(JSON.stringify({error:'Tidak ditemukan'}));
  // Statistik sosial dan radar dapat mengungkap kelompok kecil melalui selisih.
  // Tahan respons jarak jauh sampai agregasi berbasis aktor dan asal data tersedia.
  if (!local && !(process.env.VERCEL && req.method === 'GET' && url.pathname === '/api/news') && (['/api/social', '/api/social/import', '/api/chat', '/api/issue-radar', '/api/predict/stock', '/api/predict/crypto', '/api/scenario-forecasts/indicators', '/api/news', '/api/news/search', '/api/news/item', '/api/news/framing-text', '/api/news/market-events', '/api/news/market-study'].includes(url.pathname) || url.pathname.startsWith('/api/issue-radar/'))) {
    return res.writeHead(503, {'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({error:'Fitur tersedia di versi lokal.'}));
  }
  if (url.pathname === '/api/cron' && req.method === 'GET') {
    const expected = String(process.env.CRON_SECRET || ''), received = String(req.headers.authorization || '').replace(/^Bearer /, '');
    if (!expected || Buffer.byteLength(expected) !== Buffer.byteLength(received) || !timingSafeEqual(Buffer.from(expected),Buffer.from(received))) return res.writeHead(401, {'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({error:'Tidak diizinkan'}));
    try {
      const storage = snapshotStorage || (storageDriver() === 'mongo' ? await sharedMongoStorage() : null);
      if (!storage) throw new Error('Mongo diperlukan');
      const result = await createOnlineDispatcher(storage)();
      return res.writeHead(200, {'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok:true,...result}));
    } catch { return res.writeHead(500, {'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({error:'Penjadwal gagal'})); }
  }
  if (['/api/access','/api/capabilities'].includes(url.pathname) && req.method === 'GET') return res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify({ writable }));
  if (process.env.VERCEL && req.method === 'GET' && marketSnapshotPaths.includes(url.pathname)) {
    try {
      const storage = snapshotStorage || await sharedMongoStorage();
      const oldSnapshot = await createMarketSnapshotStore(storage).get(url.pathname, url.searchParams);
      const updated = await readOnlineSnapshot(storage,url.pathname,url.searchParams);
      const snapshot = updated?.savedAt > (oldSnapshot?.savedAt || 0) ? updated : oldSnapshot;
      if (snapshot?.data?.items?.length) return res.writeHead(200, {'Content-Type':'application/json; charset=utf-8','Cache-Control':snapshot.cacheControl}).end(JSON.stringify({...snapshot.data, snapshotAt:new Date(snapshot.savedAt).toISOString(), stale:snapshot.stale}));
    } catch { /* Hanya gunakan snapshot yang lulus skema. */ }
    return res.writeHead(503, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify({error:'Data sementara belum tersedia'}));
  }
  if (process.env.VERCEL && req.method === 'GET' && ['/api/news','/api/crypto/markets','/api/crypto/bubbles','/api/futures/tickers','/api/pangan'].includes(url.pathname)) {
    try {
      const snapshot = await readOnlineSnapshot(snapshotStorage || await sharedMongoStorage(),url.pathname,url.searchParams);
      if (snapshot) return res.writeHead(200, {'Content-Type':'application/json; charset=utf-8','Cache-Control':snapshot.cacheControl}).end(JSON.stringify(snapshot.data));
    } catch { /* Data belum tersedia. GET tidak memanggil sumber. */ }
    return res.writeHead(503, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify({error:'Data sementara belum tersedia'}));
  }
  if (!local && req.method === 'GET' && ['/api/scenario-forecasts','/api/projection-report'].includes(url.pathname)) {
    try {
      const storage = snapshotStorage || await sharedMongoStorage();
      let snapshot = await createCuratedSnapshotStore(storage).get(curatedSnapshotPath);
      if (!snapshot) {
        const record = await readDispatcherSnapshot(storage,'kurasi');
        const age = Date.now() - record?.savedAt;
        if (Number.isFinite(age) && age >= 0 && age < 172800000) snapshot = {data:sanitizePublicCurated(record.value),cacheControl:`public, s-maxage=${Math.max(0,3600-Math.floor(age/1000))}, stale-while-revalidate=86400`};
      }
      if (snapshot) {
        let data = snapshot.data.scenarios;
        if (url.pathname === '/api/projection-report') {
          const kind = url.searchParams.get('kind'), raw = url.searchParams.get('key') || '';
          if ([...url.searchParams.keys()].some(k => !['kind','key'].includes(k)) || url.searchParams.getAll('kind').length !== 1 || url.searchParams.getAll('key').length !== 1) return res.writeHead(400, {'Cache-Control':'no-store'}).end();
          data = curatedProjectionReport(snapshot.data,kind,kind === 'crypto' ? raw : raw.toUpperCase());
          if (!data) return res.writeHead(404, {'Cache-Control':'no-store'}).end();
        } else if (url.search) return res.writeHead(400, {'Cache-Control':'no-store'}).end();
        return res.writeHead(200, {'Content-Type':'application/json; charset=utf-8','Cache-Control':snapshot.cacheControl}).end(JSON.stringify(data));
      }
    } catch { /* Data belum tersedia atau belum lolos audit. */ }
    return res.writeHead(503, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify({error:'Data sementara belum tersedia'}));
  }
  // Di Vercel, rute yang belum memiliki snapshot tidak boleh memicu fetch,
  // analisis, atau penulisan saat dikunjungi. Aktifkan setelah skema siap.
  if (process.env.VERCEL && req.method === 'GET' && url.pathname !== '/api/citizen-evidence' && url.pathname.startsWith('/api/') && routes[`GET ${url.pathname}`]) {
    return res.writeHead(503, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify({error:'Fitur tersedia di versi lokal'}));
  }
  if (mutatingMethod(req.method) && !writable && !(req.method === 'POST' && url.pathname === '/api/chat')) return res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify({ error: 'Mode baca-saja: hanya bisa menyimpan dari Mac utama.' }));
  const handler = routes[`${req.method} ${url.pathname}`];
  if (!handler && url.pathname.startsWith('/api/')) return res.writeHead(404, {'Content-Type':'application/json'}).end(JSON.stringify({error:'Tidak ditemukan'}));
  if (!handler) return serveStatic(url.pathname, res);

  let body = "";
  if (req.method === "POST") {
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 2_000_000) return res.writeHead(413).end();
    }
  }
  try {
    let data;
    if (!privateAccess && req.method === 'GET' && url.pathname === '/api/citizen-evidence') data = {items:[],anonymous:true};
    else data = await handler(url.searchParams, body, { writable, privateAccess });
    if (!privateAccess && url.pathname === '/api/citizen-evidence' && req.method === 'POST') data = {items:[],anonymous:true};
    if (!privateAccess) data = (req.method === 'GET' ? publicMarketData(url.pathname, data) : null) ?? publicData(data);
    const json = Buffer.from(JSON.stringify(data));
    const acceptsGzip = /(?:^|,)\s*gzip\s*(?:;\s*q=(?!0(?:\.0*)?(?:,|$))[^,]+)?(?:,|$)/i.test(req.headers["accept-encoding"] || "");
    const compressed = acceptsGzip && json.length > 1024;
    const payload = compressed ? await gzipAsync(json) : json;
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Vary": "Accept-Encoding", ...(compressed ? { "Content-Encoding": "gzip" } : {}) });
    res.end(payload);
  } catch (err) {
    console.error(`[${url.pathname}] permintaan gagal`);
    res.writeHead(err.status || 502, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(privateAccess ? { error: err.status && err.status < 500 ? err.message : 'Permintaan tidak dapat diproses', ...(err.validIds ? { validIds: err.validIds } : {}) } : { error: 'Permintaan tidak dapat diproses' }));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) http.createServer(handleRequest).listen(PORT, () => {
  console.log(`Dukun Finance jalan di http://localhost:${PORT}`);
  scheduler.start();
  // Warm sequentially to share normal caches and avoid a startup request burst.
  const warmCaches = async () => {
    for (const [label, load] of [["IHSG", () => predictAsset("stock", "IHSG")], ["BTC", () => predictAsset("crypto", "bitcoin")], ["pangan", () => foodPrices()]]) {
      try { await load(); } catch (error) { console.error(`[cache awal ${label}] ${error.message}`); }
    }
  };
  void warmCaches();
  const evaluateProjections = async () => {
    for (const {kind,key} of await pendingAssets()) {
      try { const history = kind === "stock" ? await stockHistory(normalizeStockSymbol(key), "1y") : kind === "crypto" ? await coinHistory(key, 365) : await forexHistory(key, 365); await evaluateAsset(kind, key, history.points); }
      catch (error) { console.error(`[rapor proyeksi] ${kind} ${key}: ${error.message}`); }
    }
  };
  const reportInitial = setTimeout(() => evaluateProjections().catch(console.error), 15000);
  const reportTimer = setInterval(() => evaluateProjections().catch(console.error), 60 * 60_000);
  reportInitial.unref(); reportTimer.unref();

});
