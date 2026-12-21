// "Tanya Dukun" — chatbot berbasis aturan.
// Memahami pertanyaan bahasa Indonesia sederhana, lalu memanggil modul yang sudah ada
// (sinyal futures, prediksi, pangan, komoditas, medsos) dan merangkum hasilnya.
import { tickers as gateTickers, analyzeContract, formatFuturesPrice, scan } from "./futures.js";
import { scanStocks, analyzeStock } from "./stocksignals.js";
import { coinMarkets } from "./sources.js";
import { provinces, cities, foodPrices, commodities } from "./pangan.js";
import { cached } from "./cache.js";
import { forexRates, forexPrediction } from "./forex.js";

// Kode saham BEI populer (LQ45 + yang sering dibahas). Kode lain tetap dikenali jika ditulis "saham XXXX".
const IDX = new Set(
  ("ACES ADRO AADI AKRA AMMN AMRT ANTM ARTO ASII BBCA BBNI BBRI BBTN BMRI BRIS BRPT BUKA CPIN EMTK ESSA EXCL GGRM GOTO " +
    "HRUM ICBP INCO INDF INKP INTP ISAT ITMG JPFA JSMR KLBF MAPI MBMA MDKA MEDC MIKA MTEL PGAS PGEO PTBA SIDO SMGR SRTG " +
    "TBIG TINS TLKM TOWR TPIA UNTR UNVR BREN CUAN PANI DSSA BUMI DEWA RAJA PTRO WIFI MYOR HMSP BSDE CTRA PWON SMRA " +
    "INET COIN CDIA DCII FILM MLPT TOBA NCKL ENRG ELSA BNGA NISP MEGA BDMN PNBN BBYB AGRO BJBR BJTM SSIA WIKA PTPP ADHI")
    .split(" ")
);

// Kata umum yang kebetulan sama dengan simbol koin — jangan dianggap koin.
const STOP = new Set(
  ("di ke dan yang ada apa ini itu saja aja hari besok minggu bulan untuk buat bisa mau coba harga gimana bagaimana " +
    "berapa kapan dong sih ya kah nya juga lagi sekarang tolong kasih minta cek lihat info setup sinyal signal entry " +
    "long short tp sl cl open posisi futures prediksi naik turun saham koin coin crypto kripto pasar the a an of to in on " +
    "is for me my you it be do go up one ai new top max win key pump dump moon").split(" ")
);

const FOOD_WORDS = /beras|cabai|cabe|bawang|telur|minyak goreng|minyakita|gula pasir|gula konsumsi|daging|ayam|sapi|kerbau|ikan|garam|tepung|terigu|kedelai|jagung|pangan|bahan pokok|sembako/;
const COMMODITY_WORDS = /emas|gold|perak|silver|minyak mentah|minyak dunia|crude|wti|brent|gas alam|batubara|batu bara|coal|tembaga|copper|aluminium|gandum|wheat|kopi|kakao|cocoa|komoditas/;

async function coinIndex() {
  return cached("chat:coinindex", 6 * 3600_000, async () => {
    const [tk, cg] = await Promise.all([gateTickers().catch(() => []), coinMarkets(250, 1).catch(() => [])]);
    const perps = tk.map((t) => t.contract.replace(/_USDT$/, ""));
    const byName = {};
    for (const c of cg) byName[c.name.toLowerCase()] = { symbol: c.symbol.toUpperCase(), id: c.id };
    return { perps, cg: cg.map((c) => ({ symbol: c.symbol.toUpperCase(), id: c.id, name: c.name })), byName };
  });
}

async function regionIndex() {
  return cached("chat:regions", 24 * 3600_000, async () => {
    const provs = await provinces();
    const all = await Promise.all(provs.map(async (p) => ({ p, cs: await cities(p.id).catch(() => []) })));
    const cityList = [];
    for (const { p, cs } of all) for (const c of cs) cityList.push({ ...c, provinceId: p.id, provinceName: p.name });
    return { provs, cityList };
  });
}

/** Ambil entitas (koin, saham) dari teks. */
async function entities(text) {
  const lower = text.toLowerCase();
  const tokens = text.replace(/[^A-Za-z0-9$ ]/g, " ").split(/\s+/).filter(Boolean);
  const idx = await coinIndex();
  const perps = new Set(idx.perps);
  const cgSyms = new Set(idx.cg.map((c) => c.symbol));
  const coins = [];
  const stocks = [];

  for (const [name, c] of Object.entries(idx.byName)) {
    if (name.length >= 4 && new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower)) coins.push(c.symbol);
  }
  const sahamMatch = [...text.matchAll(/saham\s+\$?([A-Za-z]{4})\b/gi)].map((m) => m[1].toUpperCase());
  stocks.push(...sahamMatch);
  if (/\bihsg\b|\bcomposite\b/i.test(text)) stocks.push("IHSG");
  if (/\blq45\b/i.test(text)) stocks.push("LQ45");

  for (const raw of tokens) {
    const t = raw.replace(/^\$/, "");
    const up = t.toUpperCase();
    if (STOP.has(t.toLowerCase()) && !raw.startsWith("$") && t !== up) continue;
    if (stocks.includes(up)) continue;
    if (IDX.has(up) && !perps.has(up)) { stocks.push(up); continue; }
    if (IDX.has(up) && perps.has(up)) {
      // Kode bentrok (mis. COIN): saham jika konteks saham, selain itu koin.
      (/saham|ihsg|bei|idx|emiten/i.test(text) ? stocks : coins).push(up);
      continue;
    }
    if ((perps.has(up) || cgSyms.has(up)) && up.length >= 2 && !STOP.has(t.toLowerCase())) coins.push(up);
    else if (/^[A-Z]{4}$/.test(t) && /saham|emiten|bei|idx/i.test(text)) stocks.push(up);
  }
  return { coins: [...new Set(coins)], stocks: [...new Set(stocks)], idx };
}

// ------------------------------------------------------------------ format

const px = (v) => {
  if (v == null || !Number.isFinite(v)) return "–";
  const d = v >= 1000 ? 2 : v >= 1 ? 4 : v >= 0.01 ? 5 : 8;
  return Number(v).toLocaleString("id-ID", { maximumFractionDigits: d });
};
const rp = (v) => (Number.isFinite(v) ? `Rp${Math.round(v).toLocaleString("id-ID")}` : "–");
const pct = (v, d = 2) => (Number.isFinite(v) ? `${v > 0 ? "+" : ""}${v.toLocaleString("id-ID", {minimumFractionDigits:d, maximumFractionDigits:d})}%` : "–");
const time = (t) => new Date(t).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function futuresReply(sym, r) {
  if (r.error) return `**${sym}**: ${r.error}`;
  const s = r.setup;
  const price = (value) => formatFuturesPrice(value, r.tickSize);
  const head = `**${sym} USDT Perpetual** · harga ${price(r.price)} (${pct(r.change24h, 1)} 24j) · tren 4j ${r.trend4h}, BTC ${r.regime?.bias?.toLowerCase() ?? "-"}`;
  if (!s && r.rejected)
    return `${head}\n\n❌ ${r.rejected.reason}\n${r.rejected.explain}\n\nAku tidak memberikan level entry/SL/TP untuk setup ini.`;
  if (!s) {
    const n = r.nearSetup;
    return `${head}\n\nSaat ini **belum ada setup** untuk ${sym}.` +
      (n ? `\n⏳ Calon setup: **${n.side}** (${n.type}) — ${n.watch} Confidence perkiraan ${n.confidence}%${n.confidence < 50 ? " (di bawah 50%, kemungkinan tetap tidak diberikan)" : ""}.` : "");
  }
  return `${head}\n\n` +
    `${s.side === "LONG" ? "🟢" : "🔴"} **${s.side}** · ${s.type} · **Confidence ${s.confidence}%** (grade ${s.grade}) · EV ${s.expectedR >= 0 ? "+" : ""}${s.expectedR.toFixed(2)}R\n` +
    `- Entry: **${price(s.entry)}** (${s.entryMode === "MARKET" ? "market sekarang" : "limit"}) — ${s.entryNote}\n` +
    `- Stop loss: **${price(s.sl)}** (−${s.slPct.toFixed(2)}%)\n` +
    `- TP1: **${price(s.tp1)}** (+${s.tp1Pct.toFixed(2)}%) → tutup 50%, SL geser ke entry\n` +
    `- TP2: **${price(s.tp2)}** (+${s.tp2Pct.toFixed(2)}%)\n` +
    `- Leverage maks ${s.maxLeverage}× · berlaku sampai ${time(s.validUntil)}\n\n` +
    `🔁 Rencana B (${s.reversal.likely ? "cukup mungkin" : "cadangan"}): ${s.reversal.side} di ${price(s.reversal.entry)}, SL ${price(s.reversal.sl)}, TP ${price(s.reversal.tp1)} / ${price(s.reversal.tp2)} — ${s.reversal.trigger}\n\n` +
    `_${s.explain}_`;
}

export function predictReply(d) {
  const p = d.prediction;
  const cur = d.asset.currency === "IDR" && !d.asset.symbol.startsWith('^') ? 'Rp' : d.asset.currency === "USD" ? "$" : "";
  const f = p.forecasts.map((x) => `- ${x.label}: **${cur}${px(x.price)}** (${pct(x.changePct)}) · rentang ${cur}${px(x.low)}–${cur}${px(x.high)} · arah belum pasti${x.note ? ` — ${x.note}` : ""}`).join("\n");
  const shock = p.shock ? `\n⚡ Berita mendadak: ${p.shock.title}` : "";
  const news = d.news.items.slice(0, 3).map((n) => `- ${n.title} _(${n.source})_`).join("\n");
  const sentiment = score => {
    if (!Number.isFinite(score)) return 'belum tersedia';
    const label = Math.abs(score) < 0.1 ? 'netral' : `${score > 0 ? 'positif' : 'negatif'} ${Math.abs(score) >= 0.5 ? 'kuat' : 'lemah'}`;
    return `${label} (${score.toLocaleString('id-ID', {minimumFractionDigits: 2, maximumFractionDigits: 2})})`;
  };
  return `**${d.asset.code}** ${d.asset.name ? `(${d.asset.name})` : ""} · Arah belum pasti\n${f}${shock}\n\n` +
    `Sentimen berita ${sentiment(d.news.score)} · netizen ${d.social.buzz.label.toLowerCase()}${d.social.buzz.level == null ? '' : ` (${d.social.buzz.level}/100)`}, sentimen ${sentiment(d.social.sentiment.score)}\n` +
    `Uji balik arah 1 hari: ${p.backtest.day1.hitRate != null ? `${(p.backtest.day1.hitRate * 100).toLocaleString('id-ID', {maximumFractionDigits: 1})}% dari ${p.backtest.day1.samples} pengamatan` : "belum tersedia"} (50% mendekati lempar koin; uji sinyal teknikal, bukan kalibrasi peluang proyeksi).\n\nBerita terbaru:\n${news}`;
}

// ------------------------------------------------------------------ handler

const HELP = `Aku bisa bantu:
- **Setup futures**: "setup SOL", "sinyal DOGE", "ada setup apa hari ini?"
- **Prediksi**: "prediksi BBCA besok", "BTC seminggu ke depan", "IHSG hari ini"
- **Harga pangan**: "harga cabai rawit di Jawa Barat", "beras Kota Bandung"
- **Komoditas**: "harga emas", "batubara", "minyak"
- **Medsos & buzzer**: "cek buzzer GOTO", "netizen soal MSCI"
- **Politik**: "prabowo ngomong apa", "isu politik hari ini"
- **Pantauan**: "koin yang hampir siap"

Catatan: semua jawaban dari data & aturan di aplikasi ini — bukan saran investasi.`;

/**
 * @param message  teks pengguna
 * @param deps     { predictAsset(kind, input), socialSearch(q), overview() } dari server
 */
export async function handleChat(message, deps) {
  const text = String(message || "").trim().slice(0, 500);
  const lower = text.toLowerCase();
  if (!text || /^(\/?help|bantuan|bisa apa|menu|halo|hai|hi)\b/.test(lower)) return { reply: HELP };

  if (/\b(kurs|dolar|usd|rupiah|valas|forex)\b/i.test(text)) {
    try {
      const amount = text.match(/\b([0-9]+(?:[.,][0-9]+)?)\s*(?:usd|dolar)\b/i);
      if (amount && /rupiah|idr/i.test(text)) {
        const data = await forexRates();
        const quote = data.rates.find(r => r.pair === 'USDIDR');
        if (!quote?.rate) return { reply: 'Kurs USD/IDR belum tersedia.' };
        const n = Number(amount[1].replace(',', '.'));
        return { reply: `${n.toLocaleString('id-ID')} USD ≈ ${rp(n * quote.rate)} · ${quote.source} (${quote.date}). Kurs referensi, bukan kurs transaksi.` };
      }
      if (/prediksi|proyeksi|minggu depan/i.test(text)) {
        const data = await forexPrediction('USDIDR');
        const h = data.prediction?.forecasts?.at(-1);
        return { reply: h ? `Prediksi USD/IDR ${h.label}: ${rp(h.price)}, rentang 80% ${rp(h.low)}–${rp(h.high)}; peluang naik ${pct(h.probUp * 100)}. ${data.note} Bukan saran investasi.` : 'Riwayat kurs belum cukup untuk prediksi.' };
      }
      const data = await forexRates(); const quote = data.rates.find(r => r.pair === 'USDIDR');
      return { reply: quote?.rate ? `Kurs referensi USD/IDR: ${rp(quote.rate)} per USD · ${quote.source} (${quote.date}). ${data.note}` : 'Kurs USD/IDR belum tersedia.' };
    } catch { return { reply: 'Data kurs belum tersedia. Silakan coba lagi nanti.' }; }
  }


  // --- Berita kebijakan dan tokoh nasional
  if (/\b(prabowo|gibran|menkeu|purbaya|sri mulyani|danantara|politik|kabinet|reshuffle|apbn|gubernur bi|perry warjiyo|ojk|dpr)\b/.test(lower)) {
    const data = await deps.politicalNews();
    const requested = /\bprabowo\b/.test(lower) ? "Prabowo" : /\bgibran\b/.test(lower) ? "Gibran" : /\bpurbaya\b/.test(lower) ? "Purbaya" : /\bsri mulyani\b/.test(lower) ? "Sri Mulyani" : /\bmenkeu\b/.test(lower) ? "Menkeu" : /\bdanantara\b/.test(lower) ? "Danantara" : null;
    const selected = requested ? data.items.filter((item) => item.tokoh.includes(requested)) : data.items;
    const rows = selected.slice(0, 5).map((item) => `- ${item.title} (${item.source}, ${time(item.publishedAt)})`).join("\n");
    const people = Object.entries(data.ringkasan.perTokoh).map(([name, stat]) => `${name}: ${stat.sentimen.toFixed(2)} (${stat.jumlah})`).join(" · ");
    return { reply: `**Isu politik dan kebijakan** (${data.ringkasan.jumlah24Jam} berita 24 jam):\n${rows || "- Belum ada berita untuk topik ini."}\n\nSentimen per tokoh/topik: ${people || "belum tersedia"}.\n\nIni korelasi sentimen berita, bukan kepastian dampak pada IHSG atau rupiah.` };
  }

  // --- Medsos / buzzer
  if (/buzzer|pom ?-?pom|pompom|netizen|warganet|medsos|media sosial|viral|keriuhan|ramai di/.test(lower)) {
    const q = text.replace(/(tolong\s+)?(cek|lihat|lacak|analisis)?\s*(buzzer|pom ?-?pom|pompom|netizen|warganet|medsos|media sosial|viral|keriuhan|ramai di|soal|tentang|untuk|di)\s*/gi, " ").replace(/\s+/g, " ").trim() || "IHSG";
    const query = IDX.has(q.toUpperCase()) ? `saham ${q.toUpperCase()}` : q;
    const s = await deps.socialSearch(query);
    const top = s.origins.narratives.filter((n) => n.size >= 2).slice(0, 3)
      .map((n) => `- Kecurigaan ${n.suspicionLabel} (${n.suspicion}/100), ${n.size} postingan`).join("\n");
    return {
      reply: `**Medsos: "${q}"** · keriuhan ${s.buzz.label}${s.buzz.level == null ? '' : ` (${s.buzz.level}/100)`} · sentimen ${s.sentiment.score.toFixed(2)} dari ${s.sentiment.count} postingan\n` +
        `${s.impact}\nIndikasi koordinasi: ${Math.round(s.origins.coordinationShare * 100)}% — ${s.origins.verdict}\n\nNarasi teratas:\n${top || "- (tidak ada narasi berulang)"}`,
      actions: [{ label: "Buka pelacakan lengkap", social: q }],
    };
  }

  // --- Pangan
  if (FOOD_WORDS.test(lower) && !/minyak mentah|minyak dunia/.test(lower)) {
    const { provs, cityList } = await regionIndex();
    // "kota bandung" → Kota Bandung, "kab bandung"/"kabupaten bandung" → Kab. Bandung.
    const norm = lower.replace(/kabupaten\s+/g, "kab. ").replace(/\bkab\s+/g, "kab. ");
    const city = cityList
      .map((c) => {
        const full = c.name.toLowerCase();
        const bare = full.replace(/^(kab\.|kota)\s*/, "");
        const score = norm.includes(full) ? 2 : new RegExp(`\\b${bare.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(norm) ? 1 : 0;
        return { c, score };
      })
      .filter((x) => x.score > 0 && x.c.name.length > 3)
      .sort((a, b) => b.score - a.score || b.c.name.length - a.c.name.length)[0]?.c;
    const prov = city ? provs.find((p) => p.id === city.provinceId) : provs.filter((p) => lower.includes(p.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0];
    const items = await foodPrices({ provinceId: prov?.id || "", cityId: city?.id || "" });
    // Pilih komoditas yang cocok dengan PALING BANYAK kata ("cabai rawit" → hanya Cabai Rawit).
    const words = lower.replace(/cabe/g, "cabai").split(/\s+/).filter((w) => w.length >= 4);
    const scored = items.map((x) => ({ x, n: words.filter((w) => x.name.toLowerCase().includes(w)).length }));
    const best = Math.max(0, ...scored.map((y) => y.n));
    const match = best ? scored.filter((y) => y.n === best).map((y) => y.x) : items;
    const where = city ? `${city.name}, ${prov?.name}` : prov ? prov.name : "Nasional";
    return {
      reply: `**Harga pangan — ${where}** (konsumen, Badan Pangan):\n` +
        match.slice(0, 12).map((x) => x.reportedToday
          ? `- ${x.name}: **${rp(x.today)}**${x.unit.replace(/^Rp\.?/i, "")} (${x.changePct != null ? pct(x.changePct) : "baru"} vs ${x.yesterdayDate})`
          : `- ${x.name}: belum ada laporan hari ini${x.yesterday ? ` · kemarin **${rp(x.yesterday)}**${x.unit.replace(/^Rp\.?/i, "")}` : ""}`).join("\n"),
      actions: [{ label: "Buka tab pangan", tab: "komoditas" }],
    };
  }

  // --- Komoditas global
  if (COMMODITY_WORDS.test(lower)) {
    const list = await commodities();
    const keys = { emas: "Emas", gold: "Emas", perak: "Perak", silver: "Perak", wti: "Minyak WTI", crude: "Minyak WTI", "minyak mentah": "Minyak", "minyak dunia": "Minyak", brent: "Minyak Brent", "gas alam": "Gas", batubara: "Batubara", "batu bara": "Batubara", coal: "Batubara", tembaga: "Tembaga", copper: "Tembaga", aluminium: "Aluminium", gandum: "Gandum", wheat: "Gandum", kopi: "Kopi", kakao: "Kakao", cocoa: "Kakao" };
    const wanted = Object.entries(keys).filter(([k]) => lower.includes(k)).map(([, v]) => v);
    const rows = list.filter((c) => !wanted.length || wanted.some((w) => c.name.startsWith(w)));
    return {
      reply: `**Komoditas global**:\n` + rows.map((c) => c.error ? `- ${c.name}: data belum tersedia (${c.error})` : `- ${c.name}: **${px(c.price)}** ${c.unit} · 1h ${pct(c.change1d)} · 1mg ${pct(c.change1w)} · 1bln ${pct(c.change1m)} — terkait ${c.related}`).join("\n"),
      actions: [{ label: "Buka tab komoditas", tab: "komoditas" }],
    };
  }

  if (/setup|sinyal|signal/.test(lower)) {
    const stock = text.toUpperCase().split(/[^A-Z]+/).find((word) => IDX.has(word));
    if (stock || /saham|emiten|\bbei\b/.test(lower)) {
      const data = stock ? await analyzeStock(stock) : await scanStocks();
      if (stock) {
        const s = data.setup;
        return {reply:s ? `**${stock} LONG** · confidence ${s.confidence}% · entry ${s.entry}, SL ${s.sl}, TP1 ${s.tp1}, TP2 ${s.tp2}. Rencana B: keluar atau tunggu. Ini bukan saran investasi.` : `**${stock}**: ${data.error || data.rejected?.reason || "Belum ada setup LONG."} Risiko pasar tetap ada; bukan saran investasi.`};
      }
      return {reply:`**Sinyal saham**: ${data.setups.length} setup lolos. ${data.setups.slice(0,5).map(x=>`${x.symbol} ${x.setup.confidence}%`).join(", ") || "Belum ada setup."} ${data.errors.length ? `Data bermasalah: ${data.errors.map(x=>`${x.symbol}: ${x.error}`).join(", ")}.` : ""} Bukan saran investasi.`};
    }
  }

  const { coins, stocks } = await entities(text);
  const wantsSetup = /setup|sinyal|signal|entry|long|short|futures|perp|tp ?1|tp ?2|stop ?loss|\bsl\b|\bcl\b|open posisi|posisi/.test(lower);

  // --- Daftar setup / hampir siap
  if (/hampir siap|pantau|watchlist/.test(lower)) {
    const sc = await scan(200);
    return {
      reply: sc.near.length
        ? `**Hampir siap** (confidence perkiraan ≥ ${sc.minConfidence}%, belum boleh masuk):\n` + sc.near.map((n) => `- ${n.base} ${n.side} (${n.type}) · harga ${px(n.price)} · ${n.watch} · ${n.confidence}%`).join("\n")
        : "Belum ada koin yang mendekati titik masuk dengan confidence ≥ 50%.",
      actions: [{ label: "Buka Sinyal Futures", tab: "futures" }],
    };
  }
  if (wantsSetup && !coins.length) {
    const sc = await scan(200);
    const list = sc.setups.slice(0, 8).map(({ base, setup, tickSize }) => {
      const price = (value) => formatFuturesPrice(value, tickSize);
      return `- **${base}** ${setup.side} · confidence **${setup.confidence}%** · entry ${price(setup.entry)} · SL ${price(setup.sl)} · TP1 ${price(setup.tp1)} · TP2 ${price(setup.tp2)}`;
    }).join("\n");
    return {
      reply: `**Setup futures saat ini** (${sc.scanned} altcoin, BTC ${sc.regime.bias.toLowerCase()}):\n${list || "- Tidak ada setup dengan confidence ≥ 50% saat ini."}\n\nKetik "setup <koin>" untuk detail & rencana B. ${sc.rejected.length} setup lain ditolak karena confidence < 50%.`,
      actions: [{ label: "Buka Sinyal Futures", tab: "futures" }],
    };
  }

  // --- Setup koin tertentu
  if (coins.length && (wantsSetup || !/prediksi|ramal|besok|minggu|bulan/.test(lower))) {
    const tk = await gateTickers();
    const out = [];
    for (const sym of coins.slice(0, 3)) {
      if (!tk.some((t) => t.contract === `${sym}_USDT`)) { out.push(`**${sym}**: tidak ada kontrak USDT perpetual di Gate.io.`); continue; }
      out.push(futuresReply(sym, await analyzeContract(`${sym}_USDT`)));
    }
    return { reply: out.join("\n\n---\n\n"), actions: coins.slice(0, 3).map((c) => ({ label: `Detail ${c}`, futures: c })) };
  }

  // --- Prediksi koin / saham
  if (coins.length || stocks.length) {
    const out = [];
    const acts = [];
    for (const s of stocks.slice(0, 2)) {
      try { out.push(predictReply(await deps.predictAsset("stock", s))); acts.push({ label: `Buka ${s}`, stock: s }); }
      catch (e) { out.push(`**${s}**: gagal mengambil data (${e.message}).`); }
    }
    for (const c of coins.slice(0, 2)) {
      try { out.push(predictReply(await deps.predictAsset("crypto", c))); acts.push({ label: `Buka ${c}`, coin: c }); }
      catch (e) { out.push(`**${c}**: gagal mengambil data (${e.message}).`); }
    }
    return { reply: out.join("\n\n---\n\n"), actions: acts };
  }

  // --- Ringkasan pasar
  if (/pasar|market|kondisi|hari ini|ringkasan/.test(lower)) {
    const o = await deps.overview();
    const rows = o.tickers.map((t) => t.error ? `- ${t.key}: –` : `- ${t.key}: **${px(t.price)}**${t.change1d != null ? ` (${pct(t.change1d)})` : ""}`).join("\n");
    const b = o.marketNews.breaking[0];
    return { reply: `**Ringkasan pasar**\n${rows}\n\nSentimen berita pasar: ${o.marketNews.score.toFixed(2)}${b ? `\n⚡ ${b.title}` : ""}`, actions: [{ label: "Buka tab Pasar", tab: "pasar" }] };
  }

  return { reply: `Maaf, aku belum paham. Coba sebut kode koin/saham atau topik.\n\n${HELP}` };
}
