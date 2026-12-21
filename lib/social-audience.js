// Heuristik identitas, bukan penetapan resmi: bisa keliru dan dapat ditinjau ulang.
export function mediaAccount(post) {
  const author = String(post.author || '').toLowerCase();
  const media = /(^|[.\-_])(kumparan|antara|republika|katadata|detik|kompas|tempo|jpnn|cnnindonesia|cnbcindonesia|reuters|bloomberg|bbc|apnews)([.\-_]|$)/;
  return /(?:^|[.\-_])poster(?:[.\-_]|$)|\.brid\.gy$/.test(author) || media.test(author) ||
    (Boolean(post.externalTitle) && /https?:\/\/\S+/i.test(post.text || '') && String(post.text || '').includes(post.externalTitle));
}

export function prepareAudience(posts) {
  const key = p => `${p.platform}:${String(p.author || '').replace(/^@/, '').toLowerCase()}`;
  const media = new Set(posts.filter(p => p.author && mediaAccount(p)).map(key));
  const seen = new Set(); let duplicates = 0;
  const clean = [];
  for (const post of posts) {
    const text = String(post.text || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
    const dedupKey = post.author && text ? `${key(post)}\0${text}` : null;
    if (dedupKey && seen.has(dedupKey)) { duplicates++; continue; }
    if (dedupKey) seen.add(dedupKey);
    clean.push({ ...post, accountType: media.has(key(post)) || mediaAccount(post) ? 'media' : 'warga' });
  }
  return { posts: clean, duplicates };
}

export function foodRelevant(posts, query) {
  if (!/\b(kedelai|tepung|terigu|tapioka|singkong|cabai|cabe|beras|gula|telur|minyak goreng|pangan|tahu|tempe)\b/i.test(query || '')) return { posts, removed: 0 };
  const context = /\b(harga|mahal|murah|naik|turun|mogok|impor|ekspor|pasokan|stok|het|hap|perajin|petani|distribusi|subsidi|produksi|pasar|jual|beli|rupiah|rp\s*\d)\b/i;
  const topic = /\b(kedelai|tahu|tempe)\b/i.test(query) ? /\b(kedelai|tahu|tempe|soybean)\b/i : /\bcabai\b/i.test(query) ? /\b(cabai|cabe)\b/i : new RegExp(String(query).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const kept = posts.filter(p => topic.test(p.text || '') && context.test(p.text || ''));
  return { posts: kept, removed: posts.length - kept.length };
}

export function sampleBuzz(posts, buzz, now = Date.now()) {
  const accounts = new Set(posts.filter(p => p.author).map(p => `${p.platform}:${p.author.toLowerCase()}`)).size;
  const recent = posts.filter(p => Number.isFinite(p.publishedAt) && p.publishedAt <= now && p.publishedAt > now - 86400000);
  const older = posts.filter(p => Number.isFinite(p.publishedAt) && p.publishedAt <= now - 86400000 && p.publishedAt > now - 7 * 86400000);
  const days = new Set(older.map(p => new Date(p.publishedAt).toISOString().slice(0, 10))).size;
  const sufficient = accounts >= 30 && posts.length >= 50 && recent.length >= 10 && older.length >= 10 && days >= 3;
  // Rata-rata per hari kalender pada enam hari sebelum 24 jam terakhir.
  const baseline = older.length / 6;
  const ratio = sufficient ? recent.length / baseline : null;
  return { ...buzz(posts), level: null, ratio, dailyBaseline: baseline, last24h: recent.length, accounts, samplePosts: posts.length, baselinePosts: older.length, baselineDays: 6, sufficient,
    label: sufficient ? `${ratio.toFixed(2).replace('.', ',')}× baseline sampel` : `Belum cukup data (${accounts} akun; perlu baseline)` };
}
