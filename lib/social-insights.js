import { aggregate } from './sentiment.js';

// Daftar eksploratif buatan proyek, bukan model emosi tervalidasi.
const EMOTIONS = {
  marah: ['marah', 'murka', 'kesal', 'geram'],
  takut: ['takut', 'cemas', 'khawatir', 'panik'],
  senang: ['senang', 'gembira', 'bahagia', 'lega'],
  sedih: ['sedih', 'duka', 'kecewa', 'berduka'],
  percaya: ['percaya', 'yakin', 'optimis', 'optimistis'],
};
const STOP = new Set('yang dan di ke dari ini itu untuk dengan pada ada akan juga saja lagi sudah bisa karena atau the a an to of in is for on and it this that be are was https www com'.split(' '));
const id = p => `${p.platform}:${String(p.author || '').replace(/^@/, '').toLowerCase()}`;
function top(counts, limit = 10) {
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([value, count]) => ({ value, count }));
}
function count(map, word) { map.set(word, (map.get(word) || 0) + 1); }

export function socialInsights(posts, network, origins) {
  const nodes = new Map(network.nodes.map(n => [n.id, n]));
  const reposts = node => network.edges.filter(e => e.type === 'repost' && e.target === node.id).reduce((sum, e) => sum + e.count, 0);
  const groups = new Map();
  for (const p of posts) {
    const node = nodes.get(id(p));
    // Akun terisolasi tidak mengaku sebagai klaster percakapan.
    if (!node || !node.degree) continue;
    if (!groups.has(node.community)) groups.set(node.community, []);
    groups.get(node.community).push(p);
  }
  const words = new Map(), hashtags = new Map(), links = new Map();
  const emotions = Object.fromEntries(Object.keys(EMOTIONS).map(k => [k, 0]));
  for (const p of posts) {
    const text = String(p.text || '').toLowerCase();
    const tokens = text.replace(/https?:\/\/\S+/g, ' ').match(/[\p{L}\p{N}_]+/gu) || [];
    for (const word of tokens) if (word.length >= 4 && !STOP.has(word)) count(words, word);
    for (const tag of new Set(text.match(/#[\p{L}\p{N}_]+/gu) || [])) count(hashtags, tag);
    for (const url of new Set(text.match(/https?:\/\/[^\s]+/g) || [])) { try { count(links, new URL(url).hostname); } catch {} }
    for (const [emotion, lexicon] of Object.entries(EMOTIONS)) if (tokens.some(t => lexicon.includes(t))) emotions[emotion]++;
  }
  const clusters = [...groups].map(([community, group]) => {
    const nodeGroup = network.nodes.filter(n => n.community === community && n.degree);
    const terms = new Map();
    for (const p of group) for (const word of String(p.text || '').toLowerCase().replace(/https?:\/\/\S+/g, ' ').match(/[\p{L}\p{N}_]{4,}/gu) || []) if (!STOP.has(word)) count(terms, word);
    const groupIds = new Set(nodeGroup.map(n => n.id));
    const flags = origins.narratives.filter(n => n.signals.length && n.timeline.some(e => groupIds.has(id(e))));
    const coordination = flags.length ? { score: Math.max(...flags.map(n => n.suspicion)), reasons: [...new Set(flags.flatMap(n => n.signals))].slice(0, 4) } : null;
    return { community, accounts: nodeGroup.length, posts: group.length, label: top(terms, 3).map(t => t.value).join(' · ') || 'Klaster tanpa kata dominan', sentiment: aggregate(group, { textOf: p => p.text }).score, example: group[0]?.text || '', coordination, influencers: nodeGroup.sort((a,b) => b.degree-a.degree || b.engagement-a.engagement).slice(0,5).map(n => ({ author:n.author, platform:n.platform, posts:n.posts, degree:n.degree, engagement:n.engagement, reposts:reposts(n), accountType:n.accountType })) };
  }).sort((a,b) => b.accounts - a.accounts);
  const influencers = network.nodes.filter(n => n.degree || n.posts).sort((a,b) => b.degree-a.degree || b.engagement-a.engagement).slice(0,15).map(n => ({ author:n.author, platform:n.platform, posts:n.posts, degree:n.degree, engagement:n.engagement, reposts:reposts(n), accountType:n.accountType, community:n.community }));
  const narratives = origins.narratives.filter(n => n.size > 1).slice(0, 12).map(n => ({ ...n, timeline: n.timeline.map(event => ({ ...event, community: nodes.get(id(event))?.community || null })) }));
  const accounts = new Map();
  for (const narrative of narratives) for (const event of narrative.timeline) {
    if (!event.author || !narrative.signals.length) continue;
    const key = id(event), prior = accounts.get(key);
    if (!prior || narrative.suspicion > prior.score) accounts.set(key, { author:event.author, platform:event.platform, score:narrative.suspicion, reasons:narrative.signals });
  }
  return { clusters, influencers, hashtags:top(hashtags), words:top(words), links:top(links), emotions, narratives, coordination:[...accounts.values()].sort((a,b) => b.score-a.score).slice(0, 20) };
}
