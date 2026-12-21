// Pembanding daerah resmi, dipisahkan dari panel nasional Bapanas.
import { cached } from './cache.js';

const URL = 'https://simpasar.cianjurkab.go.id/komoditas';
const NAMES = new Map([
  ['Cabai Rawit Hijau', 'Cabai rawit hijau'],
  ['Tepung Tapioka (Aci)', 'Tepung tapioka (pati singkong)'],
  ['Ubi Kayu/Singkong', 'Singkong'],
]);

export function parseCianjur(html) {
  const island = html.match(/<astro-island\b[^>]*component-url="[^"]*PublicCommoditiesDirectory[^>]*>/);
  const attr = island?.[0].match(/\bprops="([^"]*)"/);
  if (!attr) throw new Error('Format katalog SIMPASAR berubah');
  const props = JSON.parse(attr[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
  const date = props.currentDate?.[1];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('Tanggal SIMPASAR tidak tersedia');
  const entries = props.initialCommodities?.[1];
  if (!Array.isArray(entries)) throw new Error('Katalog SIMPASAR tidak tersedia');
  return entries.flatMap((entry) => {
    const item = entry?.[1];
    const name = NAMES.get(item?.nama_komoditas?.[1]);
    const price = item?.harga_today?.[1];
    if (!name || item?.is_fallback?.[1] !== false || !Number.isFinite(price) || price <= 0 || String(item?.satuan?.[1]).toLowerCase() !== 'kg') return [];
    const previous = item.h1?.[1]?.harga?.[1];
    return [{ id: String(item.komoditas_id?.[1]), name, price, unit: 'Rp/kg', date, previous: Number.isFinite(previous) && previous > 0 ? previous : null, changePct: Number.isFinite(previous) && previous > 0 ? (price / previous - 1) * 100 : null, markets: item.total_pasar_lapor?.[1] ?? null, source: 'SIMPASAR · Disperindag Kabupaten Cianjur', url: URL }];
  });
}

export function regionalFood() {
  return cached('food:cianjur:v1', 6 * 3600_000, async () => {
    const response = await fetch(URL, { headers: { 'User-Agent': 'DukunFinance/1.0 (public economic information)' }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`SIMPASAR HTTP ${response.status}`);
    const items = parseCianjur(await response.text());
    if (!items.length) throw new Error('Harga SIMPASAR belum tersedia');
    return { items, fetchedAt: new Date().toISOString() };
  });
}
