import fs from 'node:fs/promises';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { storageDriver } from './storage/index.js';
import { readSnapshot, writeSnapshot, transactSnapshot } from './storage/snapshot.js';

const file = path.resolve('data/projection-report.json');
let queue = Promise.resolve();
const locked = fn => { const task = () => storageDriver() === 'mongo' ? transactSnapshot('projection_report','snapshot',[],fn) : fn(); const next = queue.then(task, task); queue = next.catch(() => {}); return next; };
const localDate = timestamp => new Date(timestamp + 7 * 3600_000).toISOString().slice(0, 10);
const holidays = JSON.parse(readFileSync(new URL('../data/libur-bursa.json', import.meta.url), 'utf8')).holidays;
export const sessionDate = (point, kind) => kind === 'stock' ? localDate(point.t) : new Date(point.t).toISOString().slice(0, 10);
export function baseDescription(row) {
  if (row.kind !== 'stock') return 'Harga dasar saat proyeksi dibuat';
  if (!row.baseDate) return 'Tanggal harga dasar belum tersedia';
  if (row.baseDate !== row.createdDate) return 'Harga dasar sesi sebelumnya';
  const d = new Date(row.createdAt);
  if (!Number.isFinite(d.getTime())) return 'Harga sesi yang sama; status penutupan belum dipastikan';
  const local = new Date(d.getTime() + 7 * 3600_000);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  if (minutes >= 540 && minutes < 960) return `Basis intraday · proyeksi ${String(local.getUTCHours()).padStart(2,'0')}.${String(local.getUTCMinutes()).padStart(2,'0')} WIB`;
  return 'Harga sesi yang sama; status penutupan belum dipastikan';
}
function stockTarget(createdDate, steps) {
  let date = createdDate, remaining = steps;
  while (remaining > 0) {
    const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1);
    date = d.toISOString().slice(0, 10);
    const yearHolidays = holidays[date.slice(0,4)];
    if (!yearHolidays) return null;
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !yearHolidays.includes(date)) remaining--;
  }
  return date;
}
async function read() {
  if (storageDriver() === 'mongo') { const rows = await readSnapshot('projection_report','snapshot',[]); if (!Array.isArray(rows)) throw new Error('Format arsip proyeksi tidak valid'); return rows; }
  try { const data = JSON.parse(await fs.readFile(file, 'utf8')); if (!Array.isArray(data)) throw new Error('Format arsip proyeksi tidak valid'); return data; }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
async function write(rows) {
  if (storageDriver() === 'mongo') return writeSnapshot('projection_report','snapshot',rows);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, JSON.stringify(rows, null, 2));
  await fs.rename(temp, file);
}

// Saham hanya dinilai dari riwayat sumber, setelah sesi berikutnya muncul.
export function scoreProjection(row, points, now = Date.now()) {
  const today = localDate(now);
  const daily = new Map();
  const latestStockDate = row.kind === 'stock' ? (points || []).filter(p => p.reportHistorical && Number.isFinite(p.t)).map(p => sessionDate(p, 'stock')).sort().at(-1) : null;
  for (const point of points || []) {
    if (!Number.isFinite(point.t) || !(point.close > 0)) continue;
    const date = sessionDate(point, row.kind);
    if (date > row.createdDate && date < today && (row.kind !== 'stock' || (point.reportHistorical && date < latestStockDate))) daily.set(date, row.kind === 'stock' ? (point.reportClose ?? point.close) : point.close);
  }
  const observations = [...daily].sort(([a], [b]) => a.localeCompare(b));
  const target = row.kind === 'stock' ? observations.find(([date]) => date === stockTarget(row.createdDate, row.steps)) : observations[row.steps - 1];
  if (!target) return null;
  const [actualDate, actual] = target;
  const predictedDirection = Math.sign(row.price - row.base);
  const actualDirection = Math.sign(actual - row.base);
  return { actual, actualDate, directionCorrect: predictedDirection && actualDirection ? predictedDirection === actualDirection : null, insideBand: actual >= row.low && actual <= row.high, errorPct: (row.price / actual - 1) * 100, evaluatedAt: new Date(now).toISOString() };
}

export async function recordProjection(kind, key, prediction, points, source, now = Date.now()) {
  if (!prediction || !(prediction.last > 0)) return;
  const createdDate = localDate(now);
  const candidates = [['Besok', 1], ['1 minggu', kind === 'crypto' ? 7 : 5]];
  await locked(async () => {
    const rows = await read(); let changed = false;
    for (const [label, steps] of candidates) {
      const f = prediction.forecasts?.find(x => x.label === label);
      if (!f || ![f.price, f.low, f.high, f.probUp].every(Number.isFinite) || f.low > f.high || rows.some(r => r.kind === kind && r.key === key && r.createdDate === createdDate && r.label === label)) continue;
      rows.push({ kind, key, label, steps, createdAt: new Date(now).toISOString(), createdDate, base: prediction.last, price: f.price, low: f.low, high: f.high, probUp: f.probUp, source: source || null, baseDate: points?.length ? sessionDate(points.at(-1), kind) : null, result: null }); changed = true;
    }
    if (changed) await write(rows);
  });
}
export async function reviseStockReports(histories, now = Date.now()) {
  return locked(async () => {
    const rows = await read(); let changed = 0;
    for (const row of rows) {
      if (row.kind !== 'stock' || row.source !== 'Pasardana' || row.revisions?.some(r => r.code === 'stock-session-final-v1')) continue;
      const oldBaseDate = row.baseDate, oldResult = row.result;
      // Timestamp Pasardana disimpan sebagai tengah malam WIB, sehingga tanggal UTC lama mundur satu hari.
      if (oldBaseDate) { const d = new Date(`${oldBaseDate}T00:00:00Z`); d.setUTCDate(d.getUTCDate()+1); row.baseDate = d.toISOString().slice(0,10); }
      row.result = scoreProjection(row, histories[row.key] || [], now);
      row.revisions = [...(row.revisions || []), { code:'stock-session-final-v1', at:new Date(now).toISOString(), reason:'Koreksi tanggal sesi WIB dan penilaian hanya memakai penutupan historis; hasil lama disimpan.', previousBaseDate:oldBaseDate, previousResult:oldResult }];
      changed++;
    }
    if (changed) await write(rows);
    return changed;
  });
}
export async function evaluateAsset(kind, key, points, now = Date.now()) {
  return locked(async () => {
    const rows = await read(); let changed = false;
    for (const row of rows) if (row.kind === kind && row.key === key && !row.result) { const result = scoreProjection(row, points, now); if (result) { row.result = result; changed = true; } }
    if (changed) await write(rows);
  });
}
export async function reportProjection(kind, key) {
  const rows = (await read()).filter(r => r.kind === kind && r.key === key);
  const horizons = ['Besok', '1 minggu'].map(label => {
    const relevant = rows.filter(r => r.label === label);
    const evaluated = relevant.filter(r => r.result).sort((a,b) => b.createdAt.localeCompare(a.createdAt)).slice(0,20);
    const direction = evaluated.filter(r => r.result.directionCorrect !== null);
    return { label, tested: evaluated.length, directionTested: direction.length, directionCorrect: direction.filter(r => r.result.directionCorrect).length, insideBand: evaluated.filter(r => r.result.insideBand).length, pending: relevant.filter(r => !r.result).length, recent: evaluated, bases: relevant.slice().sort((a,b) => b.createdAt.localeCompare(a.createdAt)).slice(0,20).map(r => ({createdAt:r.createdAt, base:r.base, baseDate:r.baseDate, description:baseDescription(r), evaluated:!!r.result})) };
  });
  return { kind, key, horizons };
}
export async function pendingAssets() {
  const rows = await read(); const seen = new Set();
  return rows.filter(r => !r.result && r.createdDate < localDate(Date.now())).filter(r => { const key = `${r.kind}:${r.key}`; if (seen.has(key)) return false; seen.add(key); return true; }).map(({kind,key}) => ({kind,key}));
}
