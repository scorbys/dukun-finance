import { cached } from './cache.js';

const endpoint = 'https://api.gdeltproject.org/api/v2/doc/doc?query=Indonesia%20(economy%20OR%20economic%20OR%20finance)&mode=artlist&maxrecords=30&format=json&timespan=7d&sort=datedesc';
export function normalizeGdelt(articles) {
  return (Array.isArray(articles) ? articles : []).flatMap(article => {
    try {
      const url = new URL(article.url);
      if (!['http:', 'https:'].includes(url.protocol) || !article.title || !/^\d{8}T\d{6}Z$/.test(article.seendate || '')) return [];
      const d = article.seendate;
      const publishedAt = Date.parse(`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}T${d.slice(9,11)}:${d.slice(11,13)}:${d.slice(13,15)}Z`);
      if (!Number.isFinite(publishedAt)) return [];
      return [{ title: String(article.title).slice(0, 500), link: url.href, source: `GDELT · ${url.hostname}`, publishedAt, summary: '', category: 'Global' }];
    } catch { return []; }
  });
}
export function gdeltNews() {
  return cached('news:gdelt:indonesia:v1', 3600_000, async () => {
    try {
      const response = await fetch(endpoint, { headers: { 'User-Agent': 'DukunFinance/1.0 (berita publik; cache 1 jam)', Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return { items: normalizeGdelt((await response.json()).articles), error: null };
    } catch (error) { return { items: [], error: String(error.message || error) }; }
  });
}
