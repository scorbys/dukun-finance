import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cached } from './cache.js';
import { readFoodHistoryAsync } from './food-history.js';
import { foodPrices } from './pangan.js';
import { readFileSync } from 'node:fs';

const exec = promisify(execFile);
const WORLD_URL = 'https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Historical-Data-Monthly.xlsx';
const LOCAL_URL = 'https://data.badanpangan.go.id/datasetpublications/ene/rata-rata-harga-pangan-bulanan-konsumen-nasional';
const published = JSON.parse(readFileSync(new URL('../data/harga-pangan-bulanan-publik.json', import.meta.url), 'utf8'));
const definitions = [
  { name: 'Terigu curah', pattern: /tepung terigu.*curah/i, historical: /tepung terigu curah/i, column: 'Wheat, US SRW', divisor: 1000 },
  { name: 'Minyak goreng curah', pattern: /minyak goreng curah/i, historical: /minyak goreng curah/i, column: 'Palm oil', divisor: 1000 },
  { name: 'Gula konsumsi', pattern: /gula konsumsi/i, historical: /gula pasir lokal\/curah/i, column: 'Sugar, world', divisor: 1 },
  { name: 'Kedelai impor', pattern: /kedelai.*impor/i, historical: /kedelai biji kering/i, column: 'Soybeans', divisor: 1000 },
];
const months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const quantile = (values, q) => { const sorted = [...values].sort((a,b) => a-b); const p = (sorted.length - 1) * q; return sorted[Math.floor(p)] + (sorted[Math.ceil(p)] - sorted[Math.floor(p)]) * (p % 1); };
const shiftMonth = (month, offset) => { const [year, m] = month.split('-').map(Number); return new Date(Date.UTC(year, m - 1 + offset, 1)).toISOString().slice(0,7); };
async function get(url) { const response = await fetch(url, { signal: AbortSignal.timeout(25000), headers: { 'User-Agent': 'DukunFinance/1.0' } }); if (!response.ok) throw new Error(`HTTP ${response.status}`); return response; }
const decode = s => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'");

export function parsePinkSheet(sheet, shared) {
  const strings = [...shared.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m => decode([...m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')));
  const rows = [...sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map(m => {
    const cells = {};
    for (const cell of m[1].matchAll(/<c\b([^>]*\br="([A-Z]+)\d+"[^>]*)>([\s\S]*?)<\/c>/g)) {
      const value = cell[3].match(/<v>([^<]*)<\/v>/)?.[1];
      if (value != null) cells[cell[2]] = /\bt="s"/.test(cell[1]) ? strings[Number(value)] : value;
    }
    return cells;
  });
  const header = rows.find(row => Object.values(row).includes('Soybeans') && Object.values(row).includes('Palm oil'));
  if (!header) throw new Error('Header Pink Sheet berubah');
  const columns = Object.fromEntries(definitions.map(d => [d.column, Object.keys(header).find(k => header[k] === d.column)]));
  if (Object.values(columns).some(v => !v)) throw new Error('Komoditas Pink Sheet tidak lengkap');
  const data = Object.fromEntries(definitions.map(d => [d.column, {}]));
  const rawColumns = ['Crude oil, WTI', 'Crude oil, Brent', 'Coal, Australian', 'Natural gas, US', 'Cocoa', 'Coffee, Arabica', 'Soybeans', 'Maize', 'Wheat, US SRW', 'Sugar, world', 'Aluminum', 'Copper', 'Gold', 'Silver'];
  for (const name of rawColumns) data[`raw:${name}`] = {};
  for (const row of rows) {
    const date = row.A?.match(/^(\d{4})M(\d{2})$/); if (!date) continue;
    for (const d of definitions) { const value = Number(row[columns[d.column]]); if (value > 0) data[d.column][`${date[1]}-${date[2]}`] = value / d.divisor; }
    for (const name of rawColumns) { const column = Object.keys(header).find(k => header[k] === name); const value = Number(row[column]); if (value > 0) data[`raw:${name}`][`${date[1]}-${date[2]}`] = value; }
  }
  if (definitions.some(d => Object.keys(data[d.column]).length < 12)) throw new Error('Isi Pink Sheet tidak lengkap');
  return data;
}
export async function worldMonthly() { return cached('food:pink-sheet-monthly:v2', 86400000, async () => {
  const bytes = Buffer.from(await (await get(WORLD_URL)).arrayBuffer());
  if (bytes.length > 10_000_000 || bytes.length < 1000) throw new Error('Ukuran workbook tidak sesuai');
  const dir = await mkdtemp(join(tmpdir(), 'dukun-pink-')); const file = join(dir, 'pink.xlsx');
  try { await writeFile(file, bytes); const unzip = async name => (await exec('unzip', ['-p', file, name], { maxBuffer: 12_000_000 })).stdout;
    const workbook = await unzip('xl/workbook.xml'); const relations = await unzip('xl/_rels/workbook.xml.rels');
    const id = workbook.match(/<sheet\b[^>]*name="Monthly Prices"[^>]*r:id="([^"]+)"/)?.[1];
    const target = [...relations.matchAll(/<Relationship\b([^>]+)\/?\s*>/g)].map(m => m[1]).find(s => s.includes(`Id="${id}"`))?.match(/Target="([^"]+)"/)?.[1];
    if (!target || !/^worksheets\/sheet\d+\.xml$/.test(target)) throw new Error('Lembar harga bulanan tidak ditemukan');
    return parsePinkSheet(await unzip(`xl/${target}`), await unzip('xl/sharedStrings.xml'));
  } finally { await rm(dir, { recursive: true, force: true }); }
}); }
async function localMonthly() { return cached('food:bapanas-monthly-jan2026:v1', 86400000, async () => {
  const html = await (await get(LOCAL_URL)).text();
  const encoded = html.match(/\bcsv-array="([^"]+)"/)?.[1]; if (!encoded) throw new Error('Tabel Bapanas tidak ditemukan');
  const rows = JSON.parse(decode(encoded)); const result = Object.fromEntries(definitions.map(d => [d.name, {}]));
  for (const [name, year, month, price] of rows.slice(1)) { const index = months.indexOf(month); const value = Number(String(price).replace(/[^\d]/g, '')); if (index < 0 || !value || !/^\d{4}$/.test(year)) continue;
    for (const d of definitions) if (d.historical.test(name.trim())) result[d.name][`${year}-${String(index + 1).padStart(2,'0')}`] = value;
  }
  if (Object.values(result).some(v => Object.keys(v).length < 12)) throw new Error('Riwayat Bapanas tidak lengkap'); return result;
}); }
async function forexMonthly() { return cached('food:frankfurter-monthly-usdidr:v1', 86400000, async () => {
  const json = await (await get('https://api.frankfurter.app/2021-01-01..?from=USD&to=IDR')).json(); const buckets = {};
  for (const [date, rates] of Object.entries(json.rates || {})) if (rates.IDR > 0) (buckets[date.slice(0,7)] ||= []).push(rates.IDR);
  const data = Object.fromEntries(Object.entries(buckets).map(([month, values]) => [month, values.reduce((a,b) => a+b,0) / values.length]));
  if (Object.keys(data).length < 12) throw new Error('Kurs bulanan tidak lengkap'); return data;
}); }

/** Rasio historis bulanan, input rata-rata tiga bulan sebelumnya; bulan berjalan tidak dilatih. */
export function estimateFairPrice(local, world, fx, currentMonth) {
  const input = month => { const lag = [1,2,3].map(n => shiftMonth(month, -n)); const values = lag.map(m => world[m] && fx[m] ? world[m] * fx[m] : null); return values.every(Boolean) ? values.reduce((a,b) => a+b,0) / 3 : null; };
  const training = Object.entries(local).filter(([month, price]) => /^\d{4}-\d{2}$/.test(month) && month < currentMonth && price > 0).sort(([a],[b]) => a.localeCompare(b)).map(([month, price]) => ({ month, price, input: input(month) })).filter(p => p.input).slice(-24);
  const currentInput = input(currentMonth); const base = { samples: training.length, lagMonths: '1–3', trainingStart: training[0]?.month || null, trainingEnd: training.at(-1)?.month || null, inputMonths: [3,2,1].map(n => shiftMonth(currentMonth, -n)) };
  if (!currentInput || training.length < 12) return { ...base, status: 'data belum tersedia', reason: !currentInput ? 'Data global atau kurs untuk tiga bulan sebelumnya belum lengkap.' : 'Diperlukan sekurangnya 12 bulan harga lokal yang cocok untuk kalibrasi.' };
  if (training.at(-1).month < shiftMonth(currentMonth, -12)) return { ...base, status: 'data belum tersedia', reason: 'Riwayat kalibrasi lokal lebih dari 12 bulan; menunggu data yang lebih baru.' };
  const ratios = training.map(p => p.price / p.input);
  return { ...base, status: 'tersedia', low: currentInput * quantile(ratios,.1), high: currentInput * quantile(ratios,.9) };
}
/** Walk-forward: dua belas bulan kalender sebelum bulan penilaian, tanpa melihat masa depan. */
export function backtestFairPrice(local, world, fx, currentMonth) {
  const results = [];
  for (let lag = 12; lag >= 1; lag--) {
    const month = shiftMonth(currentMonth, -lag), actual = local[month];
    if (!(actual > 0)) continue;
    const estimate = estimateFairPrice(local, world, fx, month);
    if (estimate.status === 'tersedia') results.push({ month, hit: actual >= estimate.low && actual <= estimate.high });
  }
  const hits = results.filter(r => r.hit).length;
  return { hits, tested: results.length, required: 12, coveragePct: results.length ? hits / results.length * 100 : null,
    status: results.length < 12 ? 'data belum cukup' : hits / results.length < .6 ? 'model belum andal' : 'teruji',
    firstMonth: results[0]?.month || null, lastMonth: results.at(-1)?.month || null };
}

export async function foodFairPrices() {
  const [itemsResult, localResult, worldResult, fxResult] = await Promise.allSettled([foodPrices(), localMonthly(), worldMonthly(), forexMonthly()]);
  const items = itemsResult.status === 'fulfilled' ? itemsResult.value : [];
  const history = await readFoodHistoryAsync(JSON.stringify({ provinceId: '', cityId: '', level: '3' }));
  const data = result => result.status === 'fulfilled' ? result.value : {};
  const local = data(localResult), world = data(worldResult), fx = data(fxResult);
  return { scope: 'Nasional · harga konsumen Bapanas', note: 'Asumsi pass-through proporsional: rasio harga konsumen terhadap input global × kurs tetap mengikuti distribusi historis. Kisaran persentil 10–90 memakai rata-rata input 1–3 bulan sebelumnya, kalibrasi maksimal 24 bulan. Bukan harga baku atau bukti sebab; biaya, mutu dan kebijakan ikut berpengaruh. Minyak per liter dikalibrasi terhadap CPO per kilogram.', items: definitions.map(def => {
    const item = items.find(row => def.pattern.test(row.name)); const date = item?.latestDate || null; const currentMonth = date?.slice(0,7);
    const monthly = { ...(local[def.name] || {}), ...(published.prices[def.name] || {}) }; const groups = {};
    for (const [day, price] of Object.entries(history[item?.id] || {})) if (/^\d{4}-\d{2}-\d{2}$/.test(day) && Number(price) > 0) (groups[day.slice(0,7)] ||= []).push(Number(price));
    for (const [month, values] of Object.entries(groups)) if (values.length >= 10 && !monthly[month]) monthly[month] = values.reduce((a,b) => a+b,0)/values.length;
    const publications = published.prices[def.name] ? published.sources : {};
    const base = { name: def.name, market: item?.latestPrice ?? null, date, unit: item?.unit ?? null, globalSource: `World Bank Pink Sheet · ${def.column}`, forexSource: 'Frankfurter · ECB', localSource: `Bapanas bulanan${Object.keys(publications).length ? ', publikasi Februari–Maret 2026' : ''} dan snapshot harian`, localPublicationSources: publications };
    if (!currentMonth) return { ...base, status: 'data belum tersedia', reason: 'Harga pasar nasional belum tersedia.' };
    const series = world[def.column] || {};
    const globalMonth = Object.keys(series).filter(month => month < currentMonth).sort().at(-1) || null;
    const result = estimateFairPrice(monthly, series, fx, currentMonth);
    const backtest = backtestFairPrice(monthly, series, fx, currentMonth);
    return { ...base, ...result, backtest, globalMonth, globalUsdKg: globalMonth ? series[globalMonth] : null, differencePct: result.status === 'tersedia' && base.market != null ? base.market < result.low ? (base.market/result.low-1)*100 : base.market > result.high ? (base.market/result.high-1)*100 : 0 : null };
  }) };
}
