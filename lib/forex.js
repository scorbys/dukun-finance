// Kurs referensi harian, bukan harga intraday yang dapat diperdagangkan.
import { cached } from './cache.js';
import { predict, macroScore } from './model.js';
import { googleNews, curatedNews, sbnYield, yahooHistory } from './sources.js';
import { aggregate } from './sentiment.js';

const HOUR = 3600_000;
const currencies = ['IDR', 'EUR', 'JPY', 'SGD', 'CNY', 'AUD', 'GBP', 'MYR', 'SAR'];
const pairs = ['USDIDR', 'EURIDR', 'JPYIDR', 'SGDIDR', 'CNYIDR', 'AUDIDR', 'GBPIDR', 'MYRIDR', 'SARIDR', 'EURUSD', 'USDJPY', 'GBPUSD', 'AUDUSD', 'USDCNY'];
const frankfurter = 'https://api.frankfurter.app';
const attribution = 'Rates By Exchange Rate API';
const attributionUrl = 'https://www.exchangerate-api.com';

async function json(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Sumber kurs HTTP ${response.status}`);
  return response.json();
}
const iso = date => date.toISOString().slice(0, 10);
const split = pair => {
  const clean = String(pair || 'USDIDR').toUpperCase().replace(/[\/\s-]/g, '');
  if (!pairs.includes(clean)) throw new Error('Pasangan mata uang tidak dikenal');
  return [clean.slice(0, 3), clean.slice(3)];
};
const cross = (rates, base, quote) => {
  const b = base === 'USD' ? 1 : rates[base];
  const q = quote === 'USD' ? 1 : rates[quote];
  return Number.isFinite(b) && b > 0 && Number.isFinite(q) && q > 0 ? q / b : null;
};

// Satu seri USD yang sama dipakai semua pasangan; SAR tidak tersedia di ECB.
async function frankSeries(days = 410) {
  const length = days <= 410 ? 410 : Math.ceil(days / 365) * 365 + 10;
  return cached(`forex:frankfurter:series:v3:${length}`, 6 * HOUR, async () => {
    const start = new Date(Date.now() - length * 86400_000);
    const res = await json(`${frankfurter}/${iso(start)}..?from=USD&to=${currencies.filter(x => x !== 'SAR').join(',')}`);
    if (!res.rates || !Object.keys(res.rates).length) throw new Error('Riwayat ECB kosong');
    return res;
  });
}
async function fallbackSpot() {
  return cached('forex:exchange-rate-api:spot:v1', 12 * HOUR, async () => {
    const res = await json('https://open.er-api.com/v6/latest/USD');
    if (res.result !== 'success' || !res.rates) throw new Error('Kurs cadangan kosong');
    return res;
  });
}

export async function forexHistory(pair = 'USDIDR', days = 365) {
  const [base, quote] = split(pair);
  const n = Number(days);
  if (!Number.isFinite(n) || n < 1 || n > 1095) throw new Error('days harus antara 1 dan 1095');
  const data = await frankSeries(n);
  const cutoff = Date.now() - Math.floor(n) * 86400_000;
  const points = Object.entries(data.rates).sort(([a], [b]) => a.localeCompare(b)).map(([date, rates]) => ({ t: Date.parse(`${date}T00:00:00Z`), close: cross(rates, base, quote) })).filter(p => p.t >= cutoff && p.close !== null);
  return { pair: base + quote, points, source: 'Frankfurter · ECB', sources: [{ name: 'Frankfurter · ECB', url: 'https://www.frankfurter.app/', date: data.end_date || null }], note: points.length ? 'Kurs referensi harian; bukan intraday.' : 'Riwayat pasangan ini tidak tersedia dari ECB.' };
}

export async function forexRates() {
  const [history, fallback] = await Promise.allSettled([frankSeries(), fallbackSpot()]);
  if (history.status === 'rejected' && fallback.status === 'rejected') throw new Error('Data kurs belum tersedia');
  const series = history.status === 'fulfilled' ? Object.entries(history.value.rates).sort(([a], [b]) => a.localeCompare(b)) : [];
  const fallbackData = fallback.status === 'fulfilled' ? fallback.value : null;
  const latest = series.at(-1);
  const rates = pairs.map(pair => {
    const [base, quote] = split(pair);
    const points = series.map(([date, r]) => ({ date, close: cross(r, base, quote) })).filter(p => p.close !== null);
    const p = points.at(-1);
    // Do not mix ECB and fallback observations in changes or charts.
    const value = p?.close ?? (fallbackData ? cross(fallbackData.rates, base, quote) : null);
    const changeFrom = date => {
      if (!p) return null;
      const old = [...points].reverse().find(x => x.date <= date);
      return old && old.close ? (p.close / old.close - 1) * 100 : null;
    };
    const dt = p ? new Date(`${p.date}T00:00:00Z`) : null;
    const month = dt ? new Date(dt) : null; if (month) month.setUTCMonth(month.getUTCMonth() - 1);
    return { pair, base, quote, rate: value, date: p?.date ?? (fallbackData ? iso(new Date(fallbackData.time_last_update_unix * 1000)) : null), change1d: p && points.length > 1 ? (p.close / points.at(-2).close - 1) * 100 : null, change1m: month ? changeFrom(iso(month)) : null, changeYtd: dt ? changeFrom(`${dt.getUTCFullYear() - 1}-12-31`) : null, sparkline: points.slice(-30).map(x => x.close), source: p ? 'Frankfurter · ECB' : fallbackData ? attribution : null };
  });
  return { rates, date: latest?.[0] || null, source: 'Frankfurter · ECB', sources: [{ name: 'Frankfurter · ECB', url: 'https://www.frankfurter.app/', date: latest?.[0] || null }, ...(fallbackData ? [{ name: attribution, url: attributionUrl }] : [])], note: 'Kurs referensi harian, bukan harga pasar real-time. JPY/IDR ditampilkan per 100 yen.' };
}

export async function forexPrediction(pair = 'USDIDR') {
  const history = await forexHistory(pair, 365);
  if (history.points.length < 40) return { pair: history.pair, history: history.points, prediction: null, sources: history.sources, note: 'Data riwayat belum cukup untuk prediksi (minimal 40 hari).' };
  const [curated, google, sbn, tnx] = await Promise.allSettled([curatedNews(), googleNews('rupiah dolar Bank Indonesia', { when: '7d' }), sbnYield(), yahooHistory('^TNX', '3mo')]);
  const items = [...(curated.status === 'fulfilled' ? curated.value.items : []), ...(google.status === 'fulfilled' ? google.value : [])].filter(x => /rupiah|bank indonesia|\bbi rate\b|usd.?idr|\bdolar\b/i.test(x.title || ''));
  const seen = new Set();
  const news = aggregate(items.filter(x => { const key = x.title.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; }));
  const biRate = Number(process.env.BI_RATE), fedRate = Number(process.env.FED_RATE);
  const sbnValue = sbn.status === 'fulfilled' ? sbn.value?.value : null;
  const tnxValue = tnx.status === 'fulfilled' ? tnx.value?.points?.at(-1)?.close : null;
  const factors = [];
  // The spread's influence on USD/IDR is negative: a wider IDR advantage tends to support IDR.
  if (history.pair === 'USDIDR' && process.env.BI_RATE && process.env.FED_RATE && Number.isFinite(biRate) && Number.isFinite(fedRate)) factors.push({ name: 'Selisih BI Rate − Fed', change: (biRate - fedRate) / 100, sensitivity: -8, display: biRate - fedRate, unit: ' poin' });
  if (history.pair === 'USDIDR' && Number.isFinite(sbnValue) && Number.isFinite(tnxValue)) factors.push({ name: 'Selisih SBN 10Y − US 10Y', change: (sbnValue - tnxValue) / 100, sensitivity: -5, display: sbnValue - tnxValue, unit: ' poin' });
  const macro = macroScore(factors);
  const prediction = predict(history.points, { assetClass: 'forex', news, macro });
  return { pair: history.pair, asset: { code: history.pair, symbol: history.pair, name: `${history.pair.slice(0,3)}/${history.pair.slice(3)}`, currency: history.pair.slice(3) }, history: history.points, prediction, news: { items: news.items.slice(0, 5), score: news.score, confidence: news.confidence }, macro, sources: history.sources, note: 'Kurs referensi harian; selisih suku bunga dipakai hanya jika tersedia. Bukan harga intraday.' };
}
