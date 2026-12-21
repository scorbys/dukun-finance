// Model prediksi: gabungan sinyal teknikal + makro + sentimen berita + sentimen/keriuhan medsos.
// Hasilnya distribusi (bukan satu angka pasti): harga tengah, rentang 80%, dan peluang naik.

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

function logReturns(closes) {
  const r = [];
  for (let i = 1; i < closes.length; i++) r.push(Math.log(closes[i] / closes[i - 1]));
  return r;
}

function mean(a) {
  return a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
}

function std(a) {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
}

function ema(values, period) {
  const k = 2 / (period + 1);
  const out = [];
  values.forEach((v, i) => out.push(i === 0 ? v : v * k + out[i - 1] * (1 - k)));
  return out;
}

function sma(values, period) {
  if (values.length < period) return null;
  return mean(values.slice(-period));
}

function rsi(closes, period = 14) {
  if (closes.length <= period) return 50;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gain += d; else loss -= d;
  }
  gain /= period;
  loss /= period;
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    gain = (gain * (period - 1) + Math.max(0, d)) / period;
    loss = (loss * (period - 1) + Math.max(0, -d)) / period;
  }
  if (loss === 0) return 100;
  return 100 - 100 / (1 + gain / loss);
}

/** Volatilitas harian EWMA (RiskMetrics, λ = 0.94). */
function ewmaVol(returns, lambda = 0.94) {
  if (!returns.length) return 0.02;
  let v = std(returns.slice(0, 30)) ** 2 || returns[0] ** 2;
  for (const r of returns) v = lambda * v + (1 - lambda) * r * r;
  return Math.sqrt(v);
}

// Fungsi distribusi normal kumulatif (aproksimasi Abramowitz-Stegun).
function normCdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}

/** Skor teknikal -1..+1 dari tren, momentum, dan RSI pada indeks tertentu. */
function technicalScore(closes) {
  const last = closes[closes.length - 1];
  const s20 = sma(closes, 20);
  const s50 = sma(closes, 50) ?? s20;
  const e12 = ema(closes, 12);
  const e26 = ema(closes, 26);
  const macd = e12.map((v, i) => v - e26[i]);
  const signal = ema(macd, 9);
  const hist = macd[macd.length - 1] - signal[signal.length - 1];
  const r = rsi(closes);
  const rets = logReturns(closes.slice(-21));
  const vol = std(rets) || 0.01;
  const mom = mean(rets) / vol; // momentum disesuaikan volatilitas

  const parts = {
    trend: clamp(((last / s20 - 1) + (s20 / s50 - 1)) / (vol * 3), -1, 1),
    momentum: clamp(mom * 2, -1, 1),
    macd: clamp(hist / (last * vol * 0.5), -1, 1),
    // RSI ekstrem → cenderung berbalik (mean reversion).
    rsi: r > 70 ? -clamp((r - 70) / 20, 0, 1) : r < 30 ? clamp((30 - r) / 20, 0, 1) : 0,
  };
  const score = clamp(0.35 * parts.trend + 0.25 * parts.momentum + 0.2 * parts.macd + 0.2 * parts.rsi, -1, 1);
  return { score, parts, rsi: r, sma20: s20, sma50: s50, macdHist: hist };
}

/**
 * Uji balik (backtest) sinyal teknikal: seberapa sering arahnya benar untuk 1 hari & 5 hari ke depan.
 * Ditampilkan supaya pengguna tahu seberapa (tidak) andal sinyalnya.
 */
function backtest(closes, horizon) {
  let hit = 0;
  let n = 0;
  for (let i = Math.max(60, closes.length - 180); i < closes.length - horizon; i++) {
    const s = technicalScore(closes.slice(0, i + 1)).score;
    if (Math.abs(s) < 0.1) continue;
    const fwd = closes[i + horizon] / closes[i] - 1;
    if (fwd === 0) continue;
    n++;
    if (Math.sign(fwd) === Math.sign(s)) hit++;
  }
  return { hitRate: n ? hit / n : null, samples: n };
}

/** Skor makro -1..+1 dari faktor-faktor seperti rupiah, yield, dan indeks global. */
export function macroScore(factors) {
  // factors: [{name, change (pecahan atau poin), sensitivity: tanda dampak & skala}]
  const items = factors
    .filter((f) => Number.isFinite(f.change))
    .map((f) => ({ ...f, contribution: clamp(f.change * f.sensitivity, -1, 1) }));
  const score = items.length ? clamp(items.reduce((s, f) => s + f.contribution * (f.weight ?? 1), 0) / items.reduce((s, f) => s + (f.weight ?? 1), 0), -1, 1) : 0;
  return { score, items };
}

/**
 * Prediksi utama.
 * @param points  riwayat harga harian [{t, close}]
 * @param opts    { assetClass: 'stock'|'crypto', news, social, macro, horizons }
 */
export function predict(points, { assetClass = "stock", news, social, macro, politik } = {}) {
  const closes = points.map((p) => p.close);
  if (closes.length < 40) throw new Error("Data harga terlalu sedikit untuk diprediksi (minimal 40 hari)");

  const last = closes[closes.length - 1];
  const rets = logReturns(closes);
  const sigma = ewmaVol(rets.slice(-250));
  const tech = technicalScore(closes);

  const newsScore = news?.score ?? 0;
  const newsConf = news?.confidence ?? 0;
  const socialScore = social?.sentiment?.score ?? 0;
  const socialConf = social?.sentiment?.confidence ?? 0;
  const buzzLevel = social?.buzz?.level ?? 50;
  const macroS = macro?.score ?? 0;

  // Bobot sinyal (dalam satuan "sigma per hari"). Sengaja kecil: pasar sulit ditebak,
  // dan model yang terlalu yakin lebih berbahaya daripada yang rendah hati.
  const W = assetClass === "crypto"
    ? { tech: 0.1, news: 0.14, social: 0.12, macro: 0.06 }
    : { tech: 0.08, news: 0.14, social: 0.06, macro: 0.1 };

  // Keriuhan memperbesar dampak sentimen medsos (netizen ramai = efek lebih terasa) dan volatilitas.
  const buzzAmp = 0.6 + (buzzLevel / 100) * 1.2; // 0.6x .. 1.8x
  const breaking = news?.breaking?.length ? news.breaking[0] : null;
  const shock = breaking ? clamp(breaking.sentiment, -1, 1) : 0;

  const driftComponents = {
    teknikal: W.tech * tech.score,
    berita: W.news * newsScore * (0.4 + 0.6 * newsConf),
    medsos: W.social * socialScore * (0.3 + 0.7 * socialConf) * buzzAmp,
    makro: W.macro * macroS,
    ...(politik ? { "Kebijakan & politik": W.news * 0.5 * politik.score * (0.4 + 0.6 * politik.confidence) } : {}),
  };
  const baseDrift = Object.values(driftComponents).reduce((a, b) => a + b, 0) * sigma;

  // Volatilitas dinaikkan saat ada berita mendadak atau netizen sangat riuh.
  const volMult = 1 + (breaking ? 0.35 : 0) + Math.max(0, (buzzLevel - 60) / 100);
  const sig = sigma * volMult;

  // Dampak berita/medsos meluruh: kuat di hari pertama, melemah setelahnya.
  const sentimentDrift = (driftComponents.berita + driftComponents.medsos + (driftComponents["Kebijakan & politik"] || 0)) * sigma;
  const persistentDrift = (driftComponents.teknikal + driftComponents.makro) * sigma;

  function forecast(days, label) {
    let mu = 0;
    for (let d = 1; d <= Math.ceil(days); d++) {
      const frac = Math.min(1, days - (d - 1));
      mu += frac * (persistentDrift + sentimentDrift * Math.pow(0.6, d - 1));
    }
    // Kejutan berita mendadak: sebagian besar efeknya terjadi di hari yang sama.
    mu += shock * sig * 0.5 * Math.min(1, days);
    const sd = sig * Math.sqrt(days);
    const z80 = 1.2816;
    return {
      label,
      days,
      price: last * Math.exp(mu),
      low: last * Math.exp(mu - z80 * sd),
      high: last * Math.exp(mu + z80 * sd),
      changePct: (Math.exp(mu) - 1) * 100,
      probUp: normCdf(mu / sd),
    };
  }

  // "Hari ini": untuk saham, sisa sesi perdagangan (estimasi pecahan hari); kripto: 24 jam ke depan dibagi 2.
  const now = new Date();
  let todayFrac = 0.5;
  if (assetClass === "stock") {
    // Jam bursa BEI ± 09:00–16:00 WIB (UTC+7).
    const wibHour = (now.getUTCHours() + 7) % 24 + now.getUTCMinutes() / 60;
    const wibDay = new Date(now.getTime() + 7 * 3600_000).getUTCDay();
    const open = wibDay >= 1 && wibDay <= 5;
    todayFrac = !open ? 0.0001 : wibHour < 9 ? 1 : wibHour >= 16 ? 0.0001 : (16 - wibHour) / 7;
  }

  const weekDays = assetClass === "crypto" ? 7 : 5;
  const forecasts = [
    forecast(Math.max(todayFrac, 0.0001), "Hari ini"),
    forecast(1, "Besok"),
    forecast(weekDays, "1 minggu"),
  ];
  if (assetClass === "stock" && todayFrac <= 0.001) forecasts[0].note = "Bursa sedang tutup — harga hari ini sudah final";

  // Jalur proyeksi harian untuk grafik.
  const path = [];
  for (let d = 1; d <= weekDays; d++) path.push({ day: d, ...forecast(d, `H+${d}`) });

  const bt1 = backtest(closes, 1);
  const bt5 = backtest(closes, 5);
  const totalScore = clamp(
    Object.values(driftComponents).reduce((a, b) => a + b, 0) / (W.tech + W.news + W.social + W.macro + (politik ? W.news * 0.5 : 0)),
    -1,
    1
  );

  return {
    last,
    sigmaDaily: sigma,
    volMultiplier: volMult,
    totalScore,
    stance: totalScore > 0.15 ? "Cenderung naik" : totalScore < -0.15 ? "Cenderung turun" : "Netral / sideways",
    components: Object.fromEntries(Object.entries(driftComponents).map(([k, v]) => [k, v * sigma * 100])), // % per hari
    technical: tech,
    shock: breaking ? { title: breaking.title, sentiment: breaking.sentiment, source: breaking.source, ageHours: breaking.ageHours } : null,
    forecasts,
    path,
    backtest: { day1: bt1, day5: bt5 },
  };
}
