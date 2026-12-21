import { cached } from './cache.js';
import fs from 'node:fs';
import path from 'node:path';
import {storageDriver, sharedMongoStorage} from './storage/index.js';

export const JISDOR_URL = 'https://www.bi.go.id/id/statistik/informasi-kurs/jisdor/Default.aspx';
const months = ['januari','februari','maret','april','mei','juni','juli','agustus','september','oktober','november','desember'];

export function parseJisdorRows(html) {
  const table = html.match(/<div\b[^>]*id="tableData"[^>]*>[\s\S]*?<\/table>/i)?.[0];
  if (!table) throw new Error('Tabel JISDOR tidak ditemukan');
  const rows = [...table.matchAll(/<tr\b[^>]*>\s*<td\b[^>]*>\s*(\d{1,2})\s+([a-z]+)\s+(\d{4})\s*<\/td>\s*<td\b[^>]*>\s*Rp\s*([\d.]+),([\d]{2})\s*<\/td>/gi)].map(m => {
    const month = months.indexOf(m[2].toLowerCase()) + 1;
    const date = `${m[3]}-${String(month).padStart(2,'0')}-${m[1].padStart(2,'0')}`;
    const value = Number(m[4].replaceAll('.', '') + '.' + m[5]);
    return { date, value, month };
  }).filter(x => x.month && x.value > 1000 && x.value < 100000 && !Number.isNaN(Date.parse(x.date))).sort((a,b) => b.date.localeCompare(a.date));
  if (!rows.length) throw new Error('Kurs JISDOR tidak ditemukan');
  return rows.map(({ date, value }) => ({ date, value, source: 'Bank Indonesia · JISDOR', url: JISDOR_URL }));
}

export function parseJisdor(html) { return parseJisdorRows(html)[0]; }

export function recordJisdorHistory(rows, file = path.resolve('.cache', 'jisdor-history.json')) {
  let history = {};
  try { history = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  for (const row of rows) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(row.date || '') && Number.isFinite(row.value) && row.value > 0) history[row.date] = row.value;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(history));
  fs.renameSync(tmp, file);
  return history;
}

export function compareRates(ecb, jisdor) {
  if (!(ecb?.rate > 0 && jisdor?.value > 0)) return null;
  const differencePercent = (ecb.rate / jisdor.value - 1) * 100;
  return { differencePercent, warning: Math.abs(differencePercent) > 1, ecbDate: ecb.date, jisdorDate: jisdor.date };
}

export async function jisdor() {
  const latest = await cached('bi-jisdor-v1', 60 * 60 * 1000, async () => {
    const response = await fetch(JISDOR_URL, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'DukunFinance/1.0 (public economic data dashboard)' } });
    if (!response.ok) throw new Error(`BI JISDOR HTTP ${response.status}`);
    const rows = parseJisdorRows(await response.text());
    await recordJisdorHistoryAsync(rows);
    return rows[0];
  });
  await recordJisdorHistoryAsync([latest]);
  return latest;
}

export async function recordJisdorHistoryAsync(rows) {
  if (storageDriver() !== 'mongo') return recordJisdorHistory(rows);
  return (await sharedMongoStorage()).update('jisdor_history','snapshot', history => {
    history ||= {};
    for (const row of rows) if (/^\d{4}-\d{2}-\d{2}$/.test(row.date || '') && Number.isFinite(row.value) && row.value > 0) history[row.date] = row.value;
    return history;
  });
}
