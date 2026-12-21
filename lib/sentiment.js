// Analisis sentimen berbasis leksikon (Bahasa Indonesia + Inggris) untuk berita & postingan pasar.
// Ringan dan transparan: setiap skor bisa ditelusuri ke kata pemicunya.

const POS = {
  // Indonesia
  naik: 1, menguat: 1.2, melonjak: 1.5, melesat: 1.5, meroket: 1.6, rebound: 1.1, rally: 1.2, reli: 1.2,
  hijau: 0.8, untung: 1, laba: 0.9, cuan: 1, positif: 0.9, optimis: 1, optimisme: 1, rekor: 1, "all time high": 1.4,
  tertinggi: 0.9, tumbuh: 0.8, pertumbuhan: 0.6, surplus: 0.8, dividen: 0.8, buyback: 1, akuisisi: 0.6,
  ekspansi: 0.6, "net buy": 1.2, "beli bersih": 1.2, inflow: 1, "dana asing masuk": 1.2, stabil: 0.4,
  "suku bunga turun": 1.3, "bi rate turun": 1.3, "pangkas suku bunga": 1.3, upgrade: 1, "target harga naik": 1,
  "melampaui ekspektasi": 1.2, "di atas ekspektasi": 1.1, kontrak: 0.4, investasi: 0.4, stimulus: 0.8,
  pulih: 0.9, pemulihan: 0.8, "kabar baik": 1, perbaikan: 0.5, reformasi: 0.4, "naik kelas": 1.3, upgrade: 1, lega: 0.7, bullish: 1.3, borong: 1, diborong: 1, "to the moon": 1, terbang: 0.8,
  // English
  surge: 1.4, surges: 1.4, soar: 1.5, soars: 1.5, gain: 0.8, gains: 0.8, jump: 1, jumps: 1, rise: 0.8, rises: 0.8,
  record: 0.9, beat: 1, beats: 1, approve: 1, approved: 1, approval: 0.9, adoption: 0.8, partnership: 0.6,
  inflows: 1, "rate cut": 1.2, upgraded: 1, recover: 0.8, recovery: 0.8, breakout: 1, pump: 0.8, accumulate: 0.8,
};

const NEG = {
  // Indonesia
  turun: 1, melemah: 1.2, anjlok: 1.6, ambruk: 1.7, ambles: 1.6, longsor: 1.5, terjun: 1.4, merosot: 1.3,
  terkoreksi: 0.9, koreksi: 0.8, merah: 0.8, rugi: 1.2, kerugian: 1.1, negatif: 0.9, pesimis: 1, khawatir: 0.9,
  kekhawatiran: 0.9, cemas: 0.9, panik: 1.4, defisit: 0.8, "gagal bayar": 1.8, default: 1.2, korupsi: 1.3,
  "phk": 1.1, demo: 1, demonstrasi: 1, unjuk: 0.6, kerusuhan: 1.8, rusuh: 1.6, ricuh: 1.4, suspend: 1.4,
  suspensi: 1.4, delisting: 1.8, pailit: 1.8, bangkrut: 1.8, "net sell": 1.2, "jual bersih": 1.2, outflow: 1,
  "dana asing keluar": 1.2, inflasi: 0.6, resesi: 1.4, krisis: 1.4, perang: 1.3, sanksi: 1, tarif: 0.7,
  gugatan: 0.9, ancam: 1, mengancam: 1.1, ancaman: 1, risiko: 0.6, "turun kelas": 1.5, tertahan: 0.6, risau: 0.9, mendadak: 0.4, "bisa keluar": 0.9, "keluar dari indeks": 1.2, standalone: 0.9, reklasifikasi: 0.5, kredibilitas: 0.3, digugat: 0.9, diperiksa: 0.9, tersangka: 1.3, skandal: 1.4, "suku bunga naik": 1.2,
  "bi rate naik": 1.2, "rupiah melemah": 1.3, "rupiah anjlok": 1.6, downgrade: 1.2, "di bawah ekspektasi": 1.1,
  "target harga turun": 1, boikot: 1.2, gempa: 0.8, banjir: 0.5, bearish: 1.3, "jual panik": 1.6, dump: 1.1,
  rugpull: 1.8, "rug pull": 1.8, penipuan: 1.4, scam: 1.4, diretas: 1.6, peretasan: 1.6, "auto reject bawah": 1.5, arb: 1.2,
  // English
  crash: 1.7, crashes: 1.7, plunge: 1.6, plunges: 1.6, tumble: 1.3, slump: 1.3, drop: 0.9, drops: 0.9, fall: 0.9,
  falls: 0.9, decline: 0.9, loss: 1, losses: 1, hack: 1.6, hacked: 1.6, exploit: 1.4, ban: 1.3, banned: 1.3,
  lawsuit: 1, sued: 1, fraud: 1.6, liquidation: 1.2, liquidations: 1.2, outflows: 1, selloff: 1.3, "sell-off": 1.3,
  fear: 1, recession: 1.4, war: 1.2, sanctions: 1, tariff: 0.8, tariffs: 0.8, downgraded: 1.2, warning: 0.7,
};

// Kata kunci "berita besar" yang biasanya menggerakkan pasar secara mendadak.
const HIGH_IMPACT = [
  "bi rate", "suku bunga", "the fed", "fomc", "menkeu", "menteri keuangan", "reshuffle", "presiden", "kerusuhan",
  "demo", "darurat", "msci", "ftse", "rating", "s&p", "moody", "fitch", "apbn", "defisit", "pemilu", "pilpres",
  "perang", "tarif", "ojk", "bei", "suspend", "delisting", "gagal bayar", "pailit", "akuisisi", "merger", "right issue",
  "etf", "sec", "halving", "hack", "diretas", "ban", "regulasi", "pajak kripto", "bappebti", "inflasi", "pdb", "gdp",
  "cpi", "nonfarm", "rupiah", "standalone", "frontier market", "emerging market", "danantara", "sri mulyani", "purbaya", "prabowo",
];

const NEGATORS = ["tidak", "tak", "bukan", "belum", "batal", "gagal", "not", "no", "never", "without", "tanpa"];

function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9à-ÿ%&\s-]/gi, " ")
    .split(/\s+/)
    .filter(Boolean);
}

const PHRASES_POS = Object.keys(POS).filter((k) => k.includes(" "));
const PHRASES_NEG = Object.keys(NEG).filter((k) => k.includes(" "));

/** Skor sentimen satu teks, -1 (sangat negatif) .. +1 (sangat positif). */
export function scoreText(text) {
  const lower = ` ${String(text || "").toLowerCase()} `;
  let pos = 0;
  let neg = 0;
  const hits = [];

  for (const p of PHRASES_POS) if (lower.includes(` ${p} `) || lower.includes(` ${p}`)) { pos += POS[p]; hits.push(`+${p}`); }
  for (const p of PHRASES_NEG) if (lower.includes(` ${p} `) || lower.includes(` ${p}`)) { neg += NEG[p]; hits.push(`-${p}`); }

  const toks = tokenize(text);
  toks.forEach((tok, i) => {
    const negated = NEGATORS.includes(toks[i - 1]) || NEGATORS.includes(toks[i - 2]);
    if (POS[tok] && !tok.includes(" ")) {
      if (negated) { neg += POS[tok] * 0.7; hits.push(`-(tidak ${tok})`); }
      else { pos += POS[tok]; hits.push(`+${tok}`); }
    } else if (NEG[tok] && !tok.includes(" ")) {
      if (negated) { pos += NEG[tok] * 0.5; hits.push(`+(tidak ${tok})`); }
      else { neg += NEG[tok]; hits.push(`-${tok}`); }
    }
  });

  const raw = pos - neg;
  const score = Math.tanh(raw / 2.5);
  const impact = HIGH_IMPACT.filter((k) => lower.includes(k));
  return { score, pos, neg, hits: [...new Set(hits)].slice(0, 6), highImpact: impact };
}

/**
 * Agregasi sentimen dari banyak item dengan bobot waktu (berita baru lebih berat).
 * halfLifeHours: setelah berapa jam bobot berita menjadi setengah.
 */
export function aggregate(items, { halfLifeHours = 24, textOf = (x) => x.title || x.text, weightOf = () => 1 } = {}) {
  const now = Date.now();
  let wSum = 0;
  let sSum = 0;
  const scored = items.map((it) => {
    const s = scoreText(textOf(it));
    const ageH = Math.max(0, (now - (it.publishedAt || now)) / 3600_000);
    const w = Math.pow(0.5, ageH / halfLifeHours) * weightOf(it) * (s.highImpact.length ? 1.5 : 1);
    if (s.pos + s.neg > 0) {
      wSum += w;
      sSum += w * s.score;
    }
    return { ...it, sentiment: s.score, hits: s.hits, highImpact: s.highImpact, ageHours: ageH, weight: w };
  });

  const score = wSum > 0 ? sSum / wSum : 0;
  // Kepercayaan naik seiring jumlah item yang benar-benar bermuatan sentimen.
  const opinionated = scored.filter((x) => x.hits.length).length;
  const confidence = Math.min(1, opinionated / 12);

  // Deteksi "berita mendadak": berita ≤ 6 jam, berdampak tinggi, dan sentimennya kuat.
  const breaking = scored
    .filter((x) => x.ageHours <= 6 && x.highImpact.length && Math.abs(x.sentiment) >= 0.35)
    .sort((a, b) => Math.abs(b.sentiment) - Math.abs(a.sentiment));

  return {
    score,
    confidence,
    count: items.length,
    opinionated,
    positive: scored.filter((x) => x.sentiment > 0.15).length,
    negative: scored.filter((x) => x.sentiment < -0.15).length,
    breaking,
    items: scored.sort((a, b) => b.publishedAt - a.publishedAt),
  };
}

/**
 * Ukur "keriuhan" (buzz): volume postingan 24 jam terakhir dibanding rata-rata harian sebelumnya.
 * Mengembalikan level 0..100 dan label.
 */
export function buzz(items) {
  const now = Date.now();
  const last24 = items.filter((x) => now - x.publishedAt <= 24 * 3600_000);
  const older = items.filter((x) => now - x.publishedAt > 24 * 3600_000 && now - x.publishedAt <= 7 * 24 * 3600_000);
  const olderDays = Math.max(1, Math.min(6, older.length ? (now - Math.min(...older.map((x) => x.publishedAt))) / 86400_000 - 1 : 6));
  const baseline = older.length / olderDays;
  const engagement = last24.reduce((a, x) => a + (x.engagement || 0), 0);
  const ratio = (last24.length + 1) / (baseline + 1);
  const level = Math.round(Math.max(0, Math.min(100, 50 + 35 * Math.log2(ratio) + Math.min(15, Math.log10(1 + engagement) * 5))));
  const label = level >= 80 ? "Sangat riuh" : level >= 62 ? "Riuh" : level >= 40 ? "Normal" : "Sepi";
  return { level, label, last24h: last24.length, dailyBaseline: Number(baseline.toFixed(1)), ratio: Number(ratio.toFixed(2)), engagement };
}

// Nama dan topik kebijakan dikelompokkan agar alias tidak dihitung ganda.
export const POLITIK = {
  Prabowo: ["prabowo"], Gibran: ["gibran"], Menkeu: ["menkeu", "menteri keuangan"], Purbaya: ["purbaya"], "Sri Mulyani": ["sri mulyani"],
  "Gubernur BI": ["gubernur bi", "gubernur bank indonesia"], "Perry Warjiyo": ["perry warjiyo"], Danantara: ["danantara"],
  OJK: ["ojk"], DPR: ["dpr"], APBN: ["apbn"], Kabinet: ["kabinet"], Reshuffle: ["reshuffle"],
  Pajak: ["pajak"], Subsidi: ["subsidi"], Tarif: ["tarif"], "Makan bergizi gratis": ["makan bergizi gratis", "mbg"],
};

export function politicalItems(items) {
  return items.map((item) => {
    const text = `${item.title || ""} ${item.summary || ""}`.toLowerCase();
    const tokoh = Object.entries(POLITIK).filter(([, aliases]) => aliases.some((alias) => new RegExp(`(^|[^a-z0-9])${alias}($|[^a-z0-9])`, "i").test(text))).map(([name]) => name);
    return { ...item, tokoh };
  }).filter((item) => item.tokoh.length);
}
