// Pemindai setup trading futures (USDT perpetual) untuk altcoin.
// Data: Gate.io public API (candle, funding rate, open interest, rasio long/short).
//
// Aturan setup (timeframe 4 jam, bias harian):
//   1. Trend pullback  — tren naik (EMA20 > EMA50 > EMA200) lalu harga turun menyentuh EMA20 → LONG
//                         (cermin untuk SHORT di tren turun)
//   2. Breakout retest — candle tutup menembus high/low 20 candle dengan volume tinggi → masuk saat retest level
// Level: SL berbasis swing + ATR, TP1 = 1,5R, TP2 = 3R. Setiap aturan diuji balik ke histori koin itu sendiri.
// Ini alat bantu analisis, bukan saran investasi. Aplikasi tidak pernah mengeksekusi order.
import { cached, limiter } from "./cache.js";
import { coinMarkets } from "./sources.js";

const GATE = "https://api.gateio.ws/api/v4/futures/usdt";
const gateQueue = limiter(4, 120);

async function gate(path) {
  return gateQueue(async () => {
    const res = await fetch(`${GATE}${path}`, {
      headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Gate.io HTTP ${res.status}`);
    return res.json();
  });
}

const STABLES = new Set(["USDT", "USDC", "DAI", "FDUSD", "TUSD", "USDE", "USDD", "PYUSD", "USD1", "BUSD", "USDS"]);
const MAJORS = new Set(["BTC", "ETH"]);

// ------------------------------------------------------------------ data

export function tickers() {
  return cached("gate:tickers", 2 * 60_000, () => gate("/tickers"));
}

function contractTickSizes() {
  return cached("gate:contract-tick-sizes", 60 * 60_000, async () => {
    const contracts = await gate("/contracts");
    const entries = contracts.map(({ name, order_price_round }) => [name, Number(order_price_round)]);
    return Object.fromEntries(entries.filter(([, tick]) => Number.isFinite(tick) && tick > 0));
  });
}

export function formatFuturesPrice(value, tickSize) {
  if (!Number.isFinite(value)) return "–";
  const tick = Number(tickSize);
  if (!value || !Number.isFinite(tick) || tick <= 0) {
    return value.toLocaleString("id-ID", { maximumSignificantDigits: 5 });
  }
  const significantStep = 10 ** (Math.floor(Math.log10(Math.abs(value))) - 4);
  const price = tick < significantStep ? Number(value.toPrecision(5)) : value;
  const units = price / tick;
  const rounded = Math.round(units + Number.EPSILON * Math.abs(units)) * tick;
  const [mantissa, exponent = "0"] = String(tick).split("e");
  const digits = Math.max(0, (mantissa.split(".")[1]?.length ?? 0) - Number(exponent));
  return rounded.toLocaleString("id-ID", { maximumFractionDigits: Math.min(digits, 20) });
}

/** Candle OHLCV, urut lama → baru. interval: 1h | 4h | 1d */
export function candles(contract, interval = "4h", limit = 500) {
  const ttl = interval === "1d" ? 60 * 60_000 : 10 * 60_000;
  return cached(`gate:k:${contract}:${interval}:${limit}`, ttl, async () => {
    const rows = await gate(`/candlesticks?contract=${encodeURIComponent(contract)}&interval=${interval}&limit=${limit}`);
    return rows.map((r) => ({ t: r.t * 1000, o: +r.o, h: +r.h, l: +r.l, c: +r.c, v: +r.sum || +r.v }));
  });
}

function stats(contract) {
  return cached(`gate:stats:${contract}`, 10 * 60_000, () => gate(`/contract_stats?contract=${encodeURIComponent(contract)}&interval=1h&limit=25`));
}

/** Altcoin yang diperdagangkan di Gate & termasuk 250 kripto teratas CoinGecko, diurutkan volume futures. */
export async function universe(limit = 40) {
  const [tk, m1] = await Promise.all([tickers(), coinMarkets(250, 1)]);
  const cg = new Map();
  for (const c of m1) {
    const sym = c.symbol.toUpperCase();
    if (!cg.has(sym)) cg.set(sym, c); // simbol kembar: ambil market cap terbesar (urutan CoinGecko)
  }
  return tk
    .map((t) => ({ ...t, base: t.contract.replace(/_USDT$/, "") }))
    .filter((t) => cg.has(t.base) && !STABLES.has(t.base) && !MAJORS.has(t.base))
    .sort((a, b) => +b.volume_24h_quote - +a.volume_24h_quote)
    .slice(0, limit)
    .map((t) => ({ contract: t.contract, base: t.base, name: cg.get(t.base).name, image: cg.get(t.base).image, ticker: t }));
}

// ------------------------------------------------------------------ indikator

function emaSeries(vals, p) {
  const k = 2 / (p + 1);
  const out = new Array(vals.length);
  let prev = vals[0];
  for (let i = 0; i < vals.length; i++) out[i] = prev = i === 0 ? vals[0] : vals[i] * k + prev * (1 - k);
  return out;
}

function atrSeries(k, p = 14) {
  const out = new Array(k.length).fill(null);
  let atr = 0;
  for (let i = 1; i < k.length; i++) {
    const tr = Math.max(k[i].h - k[i].l, Math.abs(k[i].h - k[i - 1].c), Math.abs(k[i].l - k[i - 1].c));
    atr = i <= p ? atr + tr / p : (atr * (p - 1) + tr) / p;
    if (i >= p) out[i] = atr;
  }
  return out;
}

function rsiSeries(closes, p = 14) {
  const out = new Array(closes.length).fill(50);
  let g = 0, l = 0;
  for (let i = 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    if (i <= p) {
      g += Math.max(d, 0) / p;
      l += Math.max(-d, 0) / p;
    } else {
      g = (g * (p - 1) + Math.max(d, 0)) / p;
      l = (l * (p - 1) + Math.max(-d, 0)) / p;
    }
    if (i >= p) out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}

export function indicators(k) {
  const c = k.map((x) => x.c);
  const ema20 = emaSeries(c, 20);
  const ema50 = emaSeries(c, 50);
  const ema200 = emaSeries(c, 200);
  const ema300 = emaSeries(c, 300); // ≈ EMA50 harian (50 hari × 6 candle 4 jam) — tren besar
  const atr = atrSeries(k);
  const rsi = rsiSeries(c);
  const volAvg = k.map((_, i) => (i < 20 ? null : k.slice(i - 20, i).reduce((s, x) => s + x.v, 0) / 20));
  return { ema20, ema50, ema200, ema300, atr, rsi, volAvg };
}

const hi = (k, from, to) => Math.max(...k.slice(Math.max(0, from), to).map((x) => x.h));
const lo = (k, from, to) => Math.min(...k.slice(Math.max(0, from), to).map((x) => x.l));

// ------------------------------------------------------------------ aturan setup

/**
 * Cek apakah ada setup pada candle ke-i (sudah tutup). Hanya memakai data ≤ i (tanpa melihat masa depan).
 * Mengembalikan {type, side, entry, sl, tp1, tp2, entryMode} atau null.
 */
export function setupAt(k, ind, i) {
  const { ema20, ema50, ema200, atr, rsi, volAvg } = ind;
  const a = atr[i];
  if (!a || i < 210) return null;
  const bar = k[i];
  const up = ema20[i] > ema50[i] && ema50[i] > ema200[i];
  const down = ema20[i] < ema50[i] && ema50[i] < ema200[i];
  const volRatio = volAvg[i] ? bar.v / volAvg[i] : 1;
  const touchedLow = lo(k, i - 2, i + 1) <= ema20[i] + 0.25 * a;
  const touchedHigh = hi(k, i - 2, i + 1) >= ema20[i] - 0.25 * a;

  const build = (type, side, entry, rawSl) => {
    // Jarak SL dijaga antara 1 dan 2,5 ATR.
    let dist = Math.abs(entry - rawSl);
    dist = Math.min(Math.max(dist, 1 * a), 2.5 * a);
    const sl = side === "LONG" ? entry - dist : entry + dist;
    const dir = side === "LONG" ? 1 : -1;
    return {
      type, side, entry, sl,
      tp1: entry + dir * 1.5 * dist,
      tp2: entry + dir * 3 * dist,
      risk: dist,
      entryMode: Math.abs(bar.c - entry) <= 0.15 * a ? "MARKET" : "LIMIT",
      volRatio, rsi: rsi[i], atr: a,
    };
  };

  // 1. Trend pullback
  if (up && bar.c > ema50[i] && touchedLow && rsi[i] >= 40 && rsi[i] <= 62 && bar.c > bar.o) {
    const entry = Math.min(bar.c, ema20[i] + 0.1 * a);
    return build("Trend pullback", "LONG", entry, lo(k, i - 10, i + 1) - 0.2 * a);
  }
  if (down && bar.c < ema50[i] && touchedHigh && rsi[i] >= 38 && rsi[i] <= 60 && bar.c < bar.o) {
    const entry = Math.max(bar.c, ema20[i] - 0.1 * a);
    return build("Trend pullback", "SHORT", entry, hi(k, i - 10, i + 1) + 0.2 * a);
  }

  // 2. Breakout + retest
  const prevHigh = hi(k, i - 20, i);
  const prevLow = lo(k, i - 20, i);
  if (bar.c > prevHigh && volRatio >= 1.5 && rsi[i] < 75 && ema20[i] > ema50[i]) {
    return build("Breakout retest", "LONG", prevHigh + 0.1 * a, prevHigh - 1.2 * a);
  }
  if (bar.c < prevLow && volRatio >= 1.5 && rsi[i] > 25 && ema20[i] < ema50[i]) {
    return build("Breakdown retest", "SHORT", prevLow - 0.1 * a, prevLow + 1.2 * a);
  }
  return null;
}

/**
 * Simulasikan satu setup ke depan. Aturan manajemen:
 *  - Order limit berlaku 3 candle; batal jika tidak terisi.
 *  - TP1 kena → tutup 50%, SL dipindah ke harga entry (breakeven).
 *  - Jika SL & TP tersentuh di candle yang sama, dianggap SL dulu (konservatif).
 * Hasil dalam satuan R (1R = jarak entry–SL).
 */
export function simulate(k, s, i, maxBars = 30) {
  const isLong = s.side === "LONG";
  let filled = s.entryMode === "MARKET" ? i : -1;
  for (let j = i + 1; filled < 0 && j <= Math.min(i + 3, k.length - 1); j++) {
    if (isLong ? k[j].l <= s.entry : k[j].h >= s.entry) filled = j;
  }
  if (filled < 0) return { outcome: "unfilled" };
  let tp1Hit = false;
  let sl = s.sl;
  for (let j = filled + (filled === i ? 1 : 0); j < Math.min(k.length, filled + maxBars); j++) {
    const b = k[j];
    const hitSl = isLong ? b.l <= sl : b.h >= sl;
    const hitTp1 = isLong ? b.h >= s.tp1 : b.l <= s.tp1;
    const hitTp2 = isLong ? b.h >= s.tp2 : b.l <= s.tp2;
    if (!tp1Hit) {
      if (hitSl) return { outcome: "SL", r: -1, bars: j - filled };
      if (hitTp1) {
        tp1Hit = true;
        sl = s.entry;
        if (hitTp2) return { outcome: "TP2", r: 2.25, bars: j - filled };
        continue;
      }
    } else {
      if (hitSl) return { outcome: "TP1", r: 0.75, bars: j - filled };
      if (hitTp2) return { outcome: "TP2", r: 2.25, bars: j - filled };
    }
  }
  // Masih berjalan di akhir data: tidak dihitung di uji balik.
  return { outcome: tp1Hit ? "TP1" : "OPEN", r: tp1Hit ? 0.75 : 0, open: true };
}

// ------------------------------------------------------------------ konteks & uji balik

/** Kondisi BTC per waktu: BULLISH jika di atas EMA50 & EMA300 (4 jam), BEARISH jika di bawah keduanya. */
function btcRegimeSeries(btc) {
  const c = btc.map((x) => x.c);
  const e50 = emaSeries(c, 50);
  const e300 = emaSeries(c, 300);
  const times = btc.map((x) => x.t);
  const regime = c.map((v, i) => (v > e50[i] && v > e300[i] ? "BULLISH" : v < e50[i] && v < e300[i] ? "BEARISH" : "CAMPURAN"));
  return (t) => {
    // cari candle BTC terakhir ≤ t (binary search)
    let lo = 0, hi = times.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans < 0 ? "CAMPURAN" : regime[ans];
  };
}

/** Fitur konteks yang SAMA dipakai untuk uji balik dan setup saat ini (agar perbandingannya adil). */
function context(k, ind, i, side, btcAt) {
  const isLong = side === "LONG";
  const bigTrendUp = k[i].c > ind.ema300[i];
  const btc = btcAt(k[i].t);
  return {
    trend: bigTrendUp === isLong ? "searah" : "melawan",
    btc: btc === "CAMPURAN" ? "campuran" : (btc === "BULLISH") === isLong ? "searah" : "melawan",
  };
}

/** Semua trade historis dari aturan setup pada satu koin, lengkap dengan konteks & hasilnya. */
function historicalTrades(k, ind, btcAt) {
  const trades = [];
  for (let i = 210; i < k.length - 4; i++) {
    const s = setupAt(k, ind, i);
    if (!s) continue;
    const r = simulate(k, s, i);
    if (r.outcome === "unfilled" || r.open) continue;
    trades.push({ type: s.type, side: s.side, ...context(k, ind, i, s.side, btcAt), outcome: r.outcome, r: r.r });
    i += 3; // hindari menghitung setup yang sama berulang
  }
  return trades;
}

export function summarize(trades) {
  const n = trades.length;
  const tp1 = trades.filter((t) => t.outcome !== "SL").length;
  const tp2 = trades.filter((t) => t.outcome === "TP2").length;
  const totalR = trades.reduce((a, t) => a + t.r, 0);
  return { trades: n, tp1Hits: tp1, tp2Hits: tp2, sl: n - tp1, winRate: n ? tp1 / n : null, tp2Rate: n ? tp2 / n : null, avgR: n ? totalR / n : null };
}

const typeKey = (type) => (type.startsWith("Trend") ? "pullback" : "breakout");

/**
 * Confidence = perkiraan peluang harga menyentuh TP1 sebelum SL.
 *  1. Peluang dasar dari SEMUA setup serupa di seluruh altcoin (jenis + arah + konteks tren & BTC),
 *     mundur ke kelompok yang lebih umum bila sampel < 25.
 *  2. Digeser oleh riwayat koin itu sendiri (penyusutan Bayes, bobot 10 trade semu).
 */
export function confidenceFor(setup, ctx, coinTrades, pool) {
  const t = typeKey(setup.type);
  const levels = [
    { key: `${t}|${setup.side}|${ctx.trend}|${ctx.btc}`, label: `${setup.type} ${setup.side}, ${ctx.trend} tren besar, ${ctx.btc} BTC` },
    { key: `${t}|${setup.side}|${ctx.trend}`, label: `${setup.type} ${setup.side}, ${ctx.trend} tren besar` },
    { key: `${t}|${setup.side}`, label: `${setup.type} ${setup.side}` },
    { key: "all", label: "semua setup" },
  ];
  const lvl = levels.find((l) => (pool[l.key]?.n ?? 0) >= 25) || levels[levels.length - 1];
  const b = pool[lvl.key] || { n: 0, tp1: 0, tp2: 0 };
  const baseP = (b.tp1 + 1) / (b.n + 2);
  const baseQ = (b.tp2 + 1) / (b.tp1 + 2); // P(TP2 | TP1)

  const mine = coinTrades.filter((x) => x.type === setup.type && x.side === setup.side);
  const mineWins = mine.filter((x) => x.outcome !== "SL").length;
  const K = 10;
  const p = (mineWins + K * baseP) / (mine.length + K);
  const ev = p * (baseQ * 2.25 + (1 - baseQ) * 0.75) - (1 - p);
  return {
    confidence: p,
    tp2GivenTp1: baseQ,
    expectedR: ev,
    basis: { label: lvl.label, n: b.n, rate: baseP },
    coin: { n: mine.length, wins: mineWins },
  };
}

// ------------------------------------------------------------------ analisis

async function btcData() {
  return cached("gate:btcdata", 10 * 60_000, async () => {
    const [k4, k1d] = await Promise.all([candles("BTC_USDT", "4h", 1000), candles("BTC_USDT", "1d", 220)]);
    return { k4, k1d };
  });
}

function regimeNow({ k4, k1d }) {
  const e4 = emaSeries(k4.map((x) => x.c), 50);
  const e1 = emaSeries(k1d.map((x) => x.c), 50);
  const last4 = k4.at(-1).c;
  const last1 = k1d.at(-1).c;
  const score = (last4 > e4.at(-1) ? 1 : -1) + (last1 > e1.at(-1) ? 1 : -1);
  return {
    btcPrice: last4,
    btc4hAboveEma50: last4 > e4.at(-1),
    btc1dAboveEma50: last1 > e1.at(-1),
    bias: score >= 2 ? "BULLISH" : score <= -2 ? "BEARISH" : "CAMPURAN",
    change24h: (last4 / k4.at(-7).c - 1) * 100,
  };
}

/** Saran leverage maksimum agar SL jauh sebelum harga likuidasi (likuidasi ≈ 1/leverage). */
function maxLeverage(slPct) {
  return Math.max(1, Math.min(10, Math.floor(1 / (2.5 * slPct))));
}

/** Tahap 1: data mentah satu koin (indikator, setup kandidat, trade historis). */
async function rawAnalysis(contract, btcAt) {
  const [k, kd, st, tk, tickSizes] = await Promise.all([
    candles(contract, "4h", 1000),
    candles(contract, "1d", 120),
    stats(contract).catch(() => []),
    tickers(),
    contractTickSizes().catch(() => ({})),
  ]);
  if (k.length < 320) return { contract, error: "Histori terlalu pendek (koin baru)" };
  const t = tk.find((x) => x.contract === contract) || {};
  const ind = indicators(k);
  const last = k.length - 1;
  const closedIdx = Date.now() - k[last].t < 4 * 3600_000 ? last - 1 : last; // candle terakhir yang SUDAH tutup

  let setup = null;
  let setupIdx = -1;
  for (let i = closedIdx; i >= closedIdx - 2; i--) {
    const s = setupAt(k, ind, i);
    if (s) {
      const after = k.slice(i + 1);
      const invalid = after.some((b) => (s.side === "LONG" ? b.l <= s.sl || b.h >= s.tp1 : b.h >= s.sl || b.l <= s.tp1));
      if (!invalid) { setup = s; setupIdx = i; }
      break;
    }
  }

  const tickSize = tickSizes[contract];
  const near = setup ? null : nearSetup(k, ind, closedIdx, btcAt, tickSize);
  const price = +t.last || k[last].c;
  const dEma50 = emaSeries(kd.map((x) => x.c), 50).at(-1);
  const oiNow = st.at(-1)?.open_interest_usd;
  const oi24 = st[0]?.open_interest_usd;
  return {
    contract,
    tickSize,
    price,
    change24h: +t.change_percentage || 0,
    volume24h: +t.volume_24h_quote || 0,
    funding: +t.funding_rate || 0,
    oiChange24h: oiNow && oi24 ? (oiNow / oi24 - 1) * 100 : null,
    longShortRatio: st.at(-1)?.lsr_account ?? null,
    dailyBias: price > dEma50 ? "BULLISH" : "BEARISH",
    rsi4h: ind.rsi[closedIdx],
    atr4h: ind.atr[closedIdx],
    trend4h: ind.ema20[closedIdx] > ind.ema50[closedIdx] && ind.ema50[closedIdx] > ind.ema200[closedIdx]
      ? "NAIK" : ind.ema20[closedIdx] < ind.ema50[closedIdx] && ind.ema50[closedIdx] < ind.ema200[closedIdx] ? "TURUN" : "SIDEWAYS",
    candles: k.slice(-120).map((x) => ({ t: x.t, o: x.o, h: x.h, l: x.l, c: x.c, v: x.v })),
    trades: historicalTrades(k, ind, btcAt),
    _setup: setup && { ...setup, ctx: context(k, ind, setupIdx, setup.side, btcAt), idx: setupIdx, t: k[setupIdx].t },
    _near: near,
    _resistance60: setup ? (setup.side === "LONG" ? hi(k, closedIdx - 60, closedIdx + 1) : lo(k, closedIdx - 60, closedIdx + 1)) : null,
  };
}

/**
 * Koin yang BELUM membentuk setup tapi harganya sudah dekat titik masuk:
 *  - tren searah & harga ≤ 1 ATR di atas/bawah EMA20 (calon pullback);
 *  - harga ≤ 0,5 ATR dari high/low 20 candle (calon breakout/breakdown).
 */
function nearSetup(k, ind, i, btcAt, tickSize) {
  const a = ind.atr[i];
  if (!a) return null;
  const c = k[i].c;
  const up = ind.ema20[i] > ind.ema50[i] && ind.ema50[i] > ind.ema200[i];
  const down = ind.ema20[i] < ind.ema50[i] && ind.ema50[i] < ind.ema200[i];
  const hi20 = hi(k, i - 19, i + 1);
  const lo20 = lo(k, i - 19, i + 1);
  const fmt = (price) => formatFuturesPrice(price, tickSize);
  const mk = (type, side, level, watch) => ({ type, side, level, watch, distancePct: (Math.abs(c - level) / c) * 100, ctx: context(k, ind, i, side, btcAt) });
  if (up && c > ind.ema20[i] && c - ind.ema20[i] <= a && ind.rsi[i] < 70)
    return mk("Trend pullback", "LONG", ind.ema20[i], `Tunggu harga turun ke EMA20 ≈ ${fmt(ind.ema20[i])} lalu candle 4 jam tutup hijau.`);
  if (down && c < ind.ema20[i] && ind.ema20[i] - c <= a && ind.rsi[i] > 30)
    return mk("Trend pullback", "SHORT", ind.ema20[i], `Tunggu harga naik ke EMA20 ≈ ${fmt(ind.ema20[i])} lalu candle 4 jam tutup merah.`);
  if (ind.ema20[i] > ind.ema50[i] && hi20 - c <= 0.5 * a)
    return mk("Breakout retest", "LONG", hi20, `Tunggu candle 4 jam tutup di atas ${fmt(hi20)} dengan volume tinggi.`);
  if (ind.ema20[i] < ind.ema50[i] && c - lo20 <= 0.5 * a)
    return mk("Breakdown retest", "SHORT", lo20, `Tunggu candle 4 jam tutup di bawah ${fmt(lo20)} dengan volume tinggi.`);
  return null;
}

/** Gabungkan trade historis semua koin per kelompok konteks. */
export function buildPool(raws) {
  const pool = {};
  const add = (key, tr) => {
    const b = (pool[key] ||= { n: 0, tp1: 0, tp2: 0 });
    b.n++;
    if (tr.outcome !== "SL") b.tp1++;
    if (tr.outcome === "TP2") b.tp2++;
  };
  for (const r of raws) {
    for (const tr of r.trades || []) {
      const t = typeKey(tr.type);
      add(`${t}|${tr.side}|${tr.trend}|${tr.btc}`, tr);
      add(`${t}|${tr.side}|${tr.trend}`, tr);
      add(`${t}|${tr.side}`, tr);
      add("all", tr);
    }
  }
  pool.meta = { coins: raws.length };
  return pool;
}

export const MIN_CONFIDENCE = 0.5;

/** Tahap 2: hitung confidence, level, dan rencana. Setup dengan confidence < 50% ditolak. */
function finalize(raw, pool, regime) {
  const { trades, _setup: setup, _near: nearCandidate, _resistance60: resistance, ...base } = raw;
  base.regime = regime;
  base.coinBacktest = summarize(trades);
  if (!setup) {
    if (nearCandidate) {
      const c = confidenceFor(nearCandidate, nearCandidate.ctx, trades, pool);
      base.nearSetup = { ...nearCandidate, tickSize: base.tickSize, confidence: Math.round(c.confidence * 100), expectedR: c.expectedR };
    }
    return { ...base, setup: null };
  }

  const conf = confidenceFor(setup, setup.ctx, trades, pool);
  const isLong = setup.side === "LONG";
  const dir = isLong ? 1 : -1;
  const price = base.price;
  const fmt = (value) => formatFuturesPrice(value, base.tickSize);

  // Faktor pasar saat ini — informasi pendukung, TIDAK mengubah angka confidence (belum teruji).
  const notes = [];
  notes.push(`${setup.ctx.trend === "searah" ? "✓" : "✗"} ${setup.ctx.trend} tren besar koin (EMA ±50 hari)`);
  notes.push(`${setup.ctx.btc === "searah" ? "✓" : setup.ctx.btc === "melawan" ? "✗" : "•"} ${setup.ctx.btc} kondisi BTC`);
  if (setup.volRatio >= 1.5) notes.push(`✓ volume ${setup.volRatio.toFixed(1)}× rata-rata`);
  if (isLong && base.funding < 0) notes.push("✓ funding negatif (short ramai → potensi short squeeze)");
  if (isLong && base.funding > 0.0005) notes.push("✗ funding sangat positif (long terlalu ramai)");
  if (!isLong && base.funding > 0.0003) notes.push("✓ funding positif tinggi (long ramai → potensi long squeeze)");
  if (!isLong && base.funding < -0.0005) notes.push("✗ funding sangat negatif (short terlalu ramai)");
  if (isLong && setup.rsi > 68) notes.push("✗ RSI tinggi, rawan koreksi");
  if (!isLong && setup.rsi < 32) notes.push("✗ RSI rendah, rawan pantulan");

  const confidencePct = Math.round(conf.confidence * 100);
  const confidenceInfo = {
    confidence: confidencePct,
    expectedR: conf.expectedR,
    tp2GivenTp1: Math.round(conf.tp2GivenTp1 * 100),
    basis: conf.basis,
    coin: conf.coin,
    explain: `Dari ${conf.basis.n} setup serupa (${conf.basis.label}) di ${pool.meta?.coins ?? "semua"} altcoin, ${Math.round(conf.basis.rate * 100)}% mencapai TP1 sebelum SL; ` +
      `riwayat ${base.contract.replace("_USDT", "")} sendiri ${conf.coin.wins}/${conf.coin.n} → perkiraan akhir ${confidencePct}%.`,
  };

  if (conf.confidence < MIN_CONFIDENCE) {
    return {
      ...base,
      setup: null,
      rejected: {
        side: setup.side,
        type: setup.type,
        ...confidenceInfo,
        reason: `Ada pola ${setup.type} ${setup.side}, tapi confidence hanya ${confidencePct}% (< ${MIN_CONFIDENCE * 100}%). Setup tidak diberikan.`,
      },
    };
  }

  const better = isLong ? price < setup.entry : price > setup.entry;
  const near = Math.abs(price - setup.entry) <= 0.15 * setup.atr;
  const entryMode = better || near ? "MARKET" : "LIMIT";
  const entryNote = better && !near
    ? `Harga sekarang (${fmt(price)}) sudah lebih baik dari rencana entry — bisa masuk market sekarang.`
    : entryMode === "MARKET" ? "Harga sudah di area entry." : `Tunggu harga ${isLong ? "turun" : "naik"} ke ${fmt(setup.entry)}.`;
  const validUntil = setup.t + 4 * 3600_000 * 4;
  const slPct = setup.risk / setup.entry;

  const tp1NearSR = Math.abs(setup.tp1 - resistance) <= 0.6 * setup.atr || (isLong ? setup.tp1 > resistance : setup.tp1 < resistance);
  const reversal = {
    side: isLong ? "SHORT" : "LONG",
    trigger: `Hanya jika harga menyentuh TP1 (${fmt(setup.tp1)}) lalu candle 1 jam/4 jam tutup kembali ${isLong ? "di bawah" : "di atas"} ${fmt(setup.tp1 - dir * 0.3 * setup.atr)} (tanda ditolak).`,
    entry: setup.tp1 - dir * 0.3 * setup.atr,
    sl: setup.tp1 + dir * 0.9 * setup.atr,
    tp1: setup.entry + dir * 0.5 * setup.risk,
    tp2: setup.entry,
    note: tp1NearSR
      ? `TP1 berada dekat ${isLong ? "resistance" : "support"} 60 candle (${fmt(resistance)}) — peluang harga berbalik di sini lebih besar.`
      : `TP1 tidak berada di ${isLong ? "resistance" : "support"} kuat — lebih mungkin lanjut ke TP2; skenario balik hanya cadangan.`,
    likely: tp1NearSR,
  };

  return {
    ...base,
    setup: {
      type: setup.type,
      side: setup.side,
      tickSize: base.tickSize,
      ...confidenceInfo,
      grade: confidencePct >= 65 ? "A" : confidencePct >= 57 ? "B" : "C",
      entryMode,
      entryNote,
      entry: setup.entry,
      sl: setup.sl,
      tp1: setup.tp1,
      tp2: setup.tp2,
      slPct: slPct * 100,
      tp1Pct: (Math.abs(setup.tp1 - setup.entry) / setup.entry) * 100,
      tp2Pct: (Math.abs(setup.tp2 - setup.entry) / setup.entry) * 100,
      rr1: 1.5,
      rr2: 3,
      maxLeverage: maxLeverage(slPct),
      notes,
      signalTime: setup.t + 4 * 3600_000,
      validUntil,
      management: [
        entryMode === "MARKET"
          ? `Buka ${setup.side} dengan order market sekarang (sekitar ${fmt(price)}). ${entryNote}`
          : `Pasang order ${setup.side} limit di ${fmt(setup.entry)}. Batalkan jika belum terisi sampai ${new Date(validUntil).toLocaleString("id-ID")}.`,
        `Batalkan juga jika harga lebih dulu menyentuh ${fmt(setup.tp1)} (TP1) atau ${fmt(setup.sl)} (SL) sebelum order terisi.`,
        `Di TP1 tutup 50% posisi, lalu geser SL ke harga entry (${fmt(setup.entry)}) → sisa posisi bebas risiko.`,
        `Sisa 50% dibiarkan ke TP2 (${fmt(setup.tp2)}).`,
      ],
      reversal,
    },
  };
}

/** Pindai universe altcoin: bangun pool uji balik, hitung confidence, kembalikan setup ≥ 50%. */
export function scan(limit = 100) {
  return cached(`gate:scan2:${limit}`, 10 * 60_000, async () => {
    const [uni, btc] = await Promise.all([universe(limit), btcData()]);
    const btcAt = btcRegimeSeries(btc.k4);
    const regime = regimeNow(btc);
    const raws = await Promise.all(
      uni.map(async (u) => {
        try {
          return { ...(await rawAnalysis(u.contract, btcAt)), base: u.base, name: u.name, image: u.image };
        } catch (e) {
          return { contract: u.contract, base: u.base, name: u.name, error: e.message };
        }
      })
    );
    const ok = raws.filter((r) => !r.error);
    const pool = buildPool(ok);
    const details = {};
    for (const r of ok) details[r.contract] = finalize(r, pool, regime);
    const all = Object.values(details);
    const setups = all.filter((r) => r.setup).sort((a, b) => b.setup.confidence - a.setup.confidence);
    const rejected = all.filter((r) => r.rejected).sort((a, b) => b.rejected.confidence - a.rejected.confidence)
      .map((r) => ({ base: r.base, contract: r.contract, tickSize: r.tickSize, side: r.rejected.side, type: r.rejected.type, confidence: r.rejected.confidence, price: r.price }));
    const nearList = all
      .filter((r) => r.nearSetup && r.nearSetup.confidence >= MIN_CONFIDENCE * 100)
      .sort((a, b) => b.nearSetup.confidence - a.nearSetup.confidence)
      .map((r) => ({ base: r.base, contract: r.contract, tickSize: r.tickSize, price: r.price, ...r.nearSetup, ctx: undefined }));
    const watch = all.filter((r) => !r.setup && !r.rejected).sort((a, b) => b.volume24h - a.volume24h)
      .map((r) => ({ base: r.base, name: r.name, contract: r.contract, tickSize: r.tickSize, price: r.price, change24h: r.change24h, trend4h: r.trend4h, rsi4h: r.rsi4h, funding: r.funding, dailyBias: r.dailyBias }));
    const top24 = [
      ...setups.map((r) => ({ base:r.base, contract:r.contract, tickSize:r.tickSize, status:"lolos", confidence:r.setup.confidence, setup:r.setup })),
      ...nearList.map((r) => ({ ...r, status:"hampir" })),
      ...rejected.map((r) => ({ base:r.base, contract:r.contract, tickSize:r.tickSize, status:"pantau", confidence:r.confidence, reason:"Setup belum mencapai confidence 50%." })),
      ...all.filter((r) => r.nearSetup && r.nearSetup.confidence < MIN_CONFIDENCE * 100).map((r) => ({ base:r.base, contract:r.contract, tickSize:r.tickSize, status:"pantau", confidence:r.nearSetup.confidence, reason:"Pola belum siap dan confidence di bawah 50%." })),
    ].sort((a,b) => b.confidence - a.confidence).slice(0,24);
    return {
      top24,
      regime,
      minConfidence: MIN_CONFIDENCE * 100,
      scanned: uni.length,
      poolSize: pool.all?.n ?? 0,
      poolWinRate: pool.all ? pool.all.tp1 / pool.all.n : null,
      pool,
      setups,
      rejected,
      near: nearList,
      watch,
      details,
      errors: raws.length - ok.length,
      generatedAt: Date.now(),
    };
  });
}

/** Analisis satu koin. Memakai pool dari hasil pindai (koin di luar 40 besar tetap dinilai dengan pool yang sama). */
export async function analyzeContract(contract) {
  const sc = await scan(100);
  if (sc.details[contract]) return sc.details[contract];
  const btc = await btcData();
  const raw = await rawAnalysis(contract, btcRegimeSeries(btc.k4));
  if (raw.error) return raw;
  return finalize(raw, sc.pool, sc.regime);
}
