// Pelacakan asal-usul postingan & deteksi pola buzzer / pom-pom saham.
//
// Cara kerja:
// 1. Postingan dikelompokkan berdasarkan kemiripan teks (shingle kata + Jaccard), sehingga
//    copy-paste atau parafrase ringan masuk ke kelompok yang sama ("narasi").
// 2. Di tiap narasi dicari pengunggah PERTAMA (postingan paling awal) = kandidat sumber.
// 3. Tiap narasi diberi skor kecurigaan 0..100 berdasarkan sinyal koordinasi.
// Ini indikasi, bukan bukti — selalu cek manual sebelum menuduh akun tertentu.

const PUMP_TERMS = [
  "ara", "auto reject atas", "to the moon", "tothemoon", "terbang", "hajar kanan", "gaskeun", "gass", "gasss",
  "serok", "borong", "multibagger", "cuan pasti", "pasti naik", "pasti cuan", "100x", "1000x", "10x",
  "jangan sampai ketinggalan", "fomo", "buruan", "last call", "sebelum terbang", "bandar masuk", "akumulasi bandar",
  "target ara", "tp ara", "hidden gem", "pump", "lambo", "wajib beli", "wajib serok", "all in", "allin",
  "jangan jual", "hold sampai", "sinyal vip", "grup vip", "join grup", "join telegram", "grup telegram", "wa grup",
  "link di bio", "cek bio", "free signal", "sinyal gratis", "rekomendasi gratis", "pasti profit", "garansi profit",
];

const STOP = new Set(
  "yang dan di ke dari ini itu untuk dengan pada ada akan juga saja lagi sudah bisa karena atau the a an to of in is for on and it this that be are was".split(" ")
);

function normalize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[@#]\w+/g, (m) => (m[0] === "#" ? m.slice(1) : " "))
    .replace(/[^a-z0-9$\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function shingles(text, n = 3) {
  const words = normalize(text).split(" ").filter((w) => w && !STOP.has(w));
  const set = new Set();
  if (words.length < n) {
    if (words.length) set.add(words.join(" "));
    return set;
  }
  for (let i = 0; i <= words.length - n; i++) set.add(words.slice(i, i + n).join(" "));
  return set;
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

function pumpTermsIn(text) {
  const t = ` ${normalize(text)} `;
  return PUMP_TERMS.filter((k) => t.includes(` ${k.trim()} `) || (k.includes(" ") && t.includes(k)));
}

/** Kelompokkan postingan menjadi narasi dan beri skor kecurigaan. */
export function traceOrigins(posts, { threshold = 0.35 } = {}) {
  const items = posts
    .filter((p) => p && p.text)
    .map((p, i) => ({ ...p, _i: i, _sh: shingles(p.text), publishedAt: p.publishedAt || Date.now() }))
    .sort((a, b) => a.publishedAt - b.publishedAt);

  // Pengelompokan rakus (greedy): bandingkan dengan perwakilan tiap kelompok.
  const clusters = [];
  for (const it of items) {
    let best = null;
    let bestSim = 0;
    for (const c of clusters) {
      const sim = Math.max(jaccard(it._sh, c.rep), ...c.members.slice(-3).map((m) => jaccard(it._sh, m._sh)));
      if (sim > bestSim) { bestSim = sim; best = c; }
    }
    if (best && bestSim >= threshold) best.members.push(it);
    else clusters.push({ rep: it._sh, members: [it] });
  }

  const now = Date.now();
  const narratives = clusters.map((c, idx) => {
    const m = c.members;
    const first = m[0];
    // Tanpa nama akun (hasil pencarian gratis), tiap link dihitung sebagai sumber terpisah.
    const authors = new Set(m.map((x) => (x.author ? `${x.platform}:${x.author}` : `url:${x.url || x._i}`)));
    const knownAuthors = new Set(m.filter((x) => x.author).map((x) => `${x.platform}:${x.author}`));
    const spanMin = (m[m.length - 1].publishedAt - first.publishedAt) / 60000;
    const pumpHits = [...new Set(m.flatMap((x) => pumpTermsIn(x.text)))];
    const known = m.filter((x) => Number.isFinite(x.accountCreated));
    const newAccounts = known.filter((x) => now - x.accountCreated < 90 * 86400_000).length;
    const lowFollow = m.filter((x) => x.followers != null && x.followers < 50).length;
    const bots = m.filter((x) => x.isBot).length;
    const platforms = [...new Set(m.map((x) => x.platform))];
    const cashtags = [...new Set(m.flatMap((x) => (String(x.text).match(/\$[A-Za-z]{2,6}\b/g) || []).map((s) => s.toUpperCase())))];

    // Sinyal koordinasi → skor 0..100
    const signals = [];
    let score = 0;
    if (authors.size >= 3) {
      const burst = spanMin <= 120;
      const pts = Math.min(35, authors.size * (burst ? 9 : 3));
      score += pts;
      const who = knownAuthors.size >= authors.size ? `${authors.size} akun berbeda` : `${authors.size} postingan terpisah`;
      signals.push(`${who} memuat teks serupa${burst ? ` dalam ${Math.max(1, Math.round(spanMin))} menit` : ""}`);
    }
    if (pumpHits.length) {
      score += Math.min(30, pumpHits.length * 8);
      signals.push(`Kata khas pom-pom: ${pumpHits.slice(0, 5).join(", ")}`);
    }
    if (known.length && newAccounts / known.length >= 0.4) {
      score += 15;
      signals.push(`${newAccounts}/${known.length} akun berumur < 90 hari`);
    }
    if (lowFollow >= 2 && lowFollow / m.length >= 0.4) {
      score += 10;
      signals.push(`${lowFollow} akun dengan follower < 50`);
    }
    if (bots) {
      score += 10;
      signals.push(`${bots} akun ditandai bot`);
    }
    if (platforms.length >= 2 && m.length >= 3) {
      score += 5;
      signals.push(`Menyebar lintas platform: ${platforms.join(", ")}`);
    }
    if (cashtags.length && pumpHits.length) {
      score += 5;
      signals.push(`Menyebut ticker ${cashtags.slice(0, 3).join(", ")} + ajakan beli`);
    }
    // Teks serupa saja (tanpa ajakan beli & tanpa sinyal akun mencurigakan) biasanya adalah
    // akun media yang cross-posting berita yang sama ke IG/FB/TikTok — bukan buzzer.
    const accountSignals = newAccounts > 0 || lowFollow >= 2 || bots > 0;
    if (!pumpHits.length && !accountSignals && score > 25) {
      score = 25;
      signals.push("Tanpa kata ajakan/pom-pom — kemungkinan akun media yang cross-posting berita yang sama");
    }
    score = Math.min(100, score);

    // Akun yang paling sering muncul di narasi (penguat / amplifier).
    const counts = {};
    for (const x of m) {
      const k = x.author || "?";
      counts[k] = (counts[k] || 0) + 1;
    }
    const amplifiers = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .filter(([author]) => author !== "?")
      .map(([author, posts]) => ({ author, posts }));

    return {
      id: idx + 1,
      size: m.length,
      uniqueAuthors: authors.size,
      platforms,
      cashtags,
      firstPost: {
        author: first.author || "(tidak diketahui)",
        authorUrl: first.authorUrl,
        platform: first.platform,
        text: first.text,
        url: first.url,
        publishedAt: first.publishedAt,
        followers: first.followers ?? null,
        accountAgeDays: Number.isFinite(first.accountCreated) ? Math.round((now - first.accountCreated) / 86400_000) : null,
      },
      spanMinutes: Math.round(spanMin),
      suspicion: score,
      suspicionLabel: score >= 60 ? "Tinggi" : score >= 30 ? "Sedang" : "Rendah",
      signals,
      amplifiers,
      timeline: m.map((x) => ({ author: x.author, platform: x.platform, publishedAt: x.publishedAt, url: x.url })),
    };
  });

  // Urutkan: narasi paling mencurigakan dan paling besar dulu.
  narratives.sort((a, b) => b.suspicion - a.suspicion || b.size - a.size);

  const totalPosts = items.length;
  const coordinatedPosts = narratives.filter((n) => n.suspicion >= 30).reduce((s, n) => s + n.size, 0);
  return {
    totalPosts,
    narratives,
    coordinationShare: totalPosts ? coordinatedPosts / totalPosts : 0,
    verdict:
      totalPosts < 3
        ? "Data terlalu sedikit untuk menilai koordinasi"
        : coordinatedPosts / totalPosts >= 0.3
        ? "Beberapa pola teks serupa dan waktunya perlu ditinjau; ini bukan bukti koordinasi."
        : coordinatedPosts / totalPosts >= 0.1
        ? "Ada sebagian narasi yang tampak terkoordinasi. Cek akun pengunggah pertamanya."
        : "Tidak ada pola koordinasi yang menonjol dalam sampel; hasil ini tidak membuktikan percakapan organik.",
  };
}

/**
 * Parse postingan yang ditempel/diimpor pengguna dari platform mana pun (Instagram, Facebook, TikTok, dll).
 * Menerima JSON array [{text, author, platform, publishedAt|time, url, followers}] atau CSV dengan header,
 * atau teks biasa: satu postingan per baris dengan format opsional "YYYY-MM-DD HH:mm | @akun | teks".
 */
export function parseImported(raw, defaultPlatform = "Impor") {
  const s = String(raw || "").trim();
  if (!s) return [];
  const toTime = (v) => {
    const t = typeof v === "number" ? v : Date.parse(v);
    return Number.isFinite(t) ? t : Date.now();
  };
  const norm = (o) => ({
    platform: o.platform || defaultPlatform,
    text: String(o.text || o.caption || o.content || o.message || ""),
    author: o.author || o.username || o.user || o.akun,
    url: o.url || o.link,
    publishedAt: toTime(o.publishedAt || o.time || o.timestamp || o.date || o.waktu),
    followers: o.followers != null ? Number(o.followers) : null,
    accountCreated: o.accountCreated ? toTime(o.accountCreated) : undefined,
    engagement: Number(o.engagement || o.likes || 0) || 0,
  });

  if (s.startsWith("[")) {
    try {
      return JSON.parse(s).map(norm).filter((p) => p.text);
    } catch {
      /* lanjut ke format teks */
    }
  }

  const lines = s.split(/\r?\n/).filter((l) => l.trim());
  const header = lines[0].toLowerCase();
  if (header.includes(",") && /(text|caption|content|teks)/.test(header)) {
    const cols = header.split(",").map((c) => c.trim());
    return lines.slice(1).map((line) => {
      // CSV sederhana dengan dukungan tanda kutip.
      const vals = [];
      let cur = "";
      let q = false;
      for (const ch of line) {
        if (ch === '"') q = !q;
        else if (ch === "," && !q) { vals.push(cur); cur = ""; }
        else cur += ch;
      }
      vals.push(cur);
      const o = {};
      cols.forEach((c, i) => (o[c === "teks" ? "text" : c] = vals[i]?.trim()));
      return norm(o);
    }).filter((p) => p.text);
  }

  return lines.map((line) => {
    const parts = line.split("|").map((x) => x.trim());
    if (parts.length >= 3) return norm({ time: parts[0], author: parts[1].replace(/^@/, ""), text: parts.slice(2).join(" | ") });
    if (parts.length === 2) return norm({ author: parts[0].replace(/^@/, ""), text: parts[1] });
    return norm({ text: line });
  });
}
