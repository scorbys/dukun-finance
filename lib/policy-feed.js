import { cached } from './cache.js';
import { parseRss } from './sources.js';
import { robotsAllows } from './article-extract.js';

const options = () => ({ redirect: 'error', signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'DukunFinanceBot/1.0' } });
async function feed(name, url, ttl, checkRobots) {
  return cached(`policy:rss:v2:${name}`, ttl, async () => {
    const base = new URL(url).origin;
    if (checkRobots) {
      const robots = await fetch(`${base}/robots.txt`, options());
      if (!robots.ok || !(robots.headers.get('content-type') || '').includes('text/plain')) throw new Error('Aturan robots belum dapat diverifikasi');
      if (!robotsAllows(await robots.text(), new URL(url).pathname)) throw new Error('Feed tidak diizinkan robots.txt');
    }
    const response = await fetch(url, options());
    if (!response.ok) throw new Error(`Feed HTTP ${response.status}`);
    const xml = await response.text();
    if (!/<rss\b/i.test(xml)) throw new Error('Feed tidak valid');
    return { fetchedAt: Date.now(), source: name, items: parseRss(xml).filter(item => { try { return new URL(item.link).origin === base; } catch { return false; } }).slice(0, 20) };
  });
}
export async function policyFeed() {
  const sources = await Promise.allSettled([
    // Setkab RSS saja atas instruksi pengguna; robots tidak terbaca, jangan ambil artikel.
    feed('Setkab', 'https://setkab.go.id/feed/', 3600000, false),
    feed('Kemendag', 'https://www.kemendag.go.id/rss.xml', 24 * 3600000, true),
  ]);
  return { sources: sources.map((s, i) => s.status === 'fulfilled' ? s.value : { source: ['Setkab', 'Kemendag'][i], error: s.reason.message, items: [] }) };
}
