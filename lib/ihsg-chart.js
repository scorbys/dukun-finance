// Grafik terpisah dari model: penutupan resmi tetap dari Pasardana.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { idxHistory } from './idx.js';
import { yahooHistory } from './sources.js';
import {storageDriver, sharedMongoStorage} from './storage/index.js';

const snapshotFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.cache', 'ihsg-intraday.json');
const dateKey = t => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

export function mergeIhsgOhlcv(official, yahoo) {
  const byDate = new Map(yahoo.filter(p => Number.isFinite(p.t)).map(p => [dateKey(p.t), p]));
  return official.flatMap(p => {
    const q = byDate.get(dateKey(p.t));
    if (!q || q.ohlcObserved === false || ![q.open, q.high, q.low, p.close].every(Number.isFinite) || q.high < Math.max(q.open, p.close) || q.low > Math.min(q.open, p.close)) return [];
    return [{ t: p.t, o: q.open, h: q.high, l: q.low, c: p.close, ...(q.close === null ? { partial: true } : {}), ...(q.volumeObserved !== false && Number.isFinite(q.volume) && q.volume >= 0 ? { v: q.volume } : {}) }];
  });
}

export function updateObservedSnapshot(rows, now, price) {
  if (!Number.isFinite(now) || !Number.isFinite(price) || price <= 0) return rows;
  const key = dateKey(now), current = rows.find(row => row.date === key);
  const point = current ? { ...current, high: Math.max(current.high, price), low: Math.min(current.low, price), last: price, lastAt: now } : { date: key, first: price, high: price, low: price, last: price, firstAt: now, lastAt: now };
  return [...rows.filter(row => row.date !== key), point].sort((a,b) => a.date.localeCompare(b.date)).slice(-2000);
}

export async function captureIhsgObservation(history, now = Date.now()) {
  const local = new Date(now + 7 * 3600000), day = local.getUTCDay(), minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  const last = history.points?.at(-1);
  if (day < 1 || day > 5 || minutes < 540 || minutes >= 960 || !last || dateKey(last.t) !== dateKey(now)) return;
  if (storageDriver() === 'mongo') { await (await sharedMongoStorage()).update('ihsg_intraday','snapshot', rows => updateObservedSnapshot(Array.isArray(rows) ? rows : [], now, last.close)); return; }
  let rows = []; try { rows = JSON.parse(await fs.readFile(snapshotFile, 'utf8')); if (!Array.isArray(rows)) rows = []; } catch {}
  await fs.mkdir(path.dirname(snapshotFile), { recursive: true });
  await fs.writeFile(snapshotFile, JSON.stringify(updateObservedSnapshot(rows, now, last.close)));
}

export function recordedCandles(rows) {
  return rows.filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r.date || '') && [r.first, r.high, r.low, r.last].every(Number.isFinite) && r.first > 0 && r.low > 0 && r.high >= Math.max(r.first, r.last) && r.low <= Math.min(r.first, r.last)).map(r => ({ t: Date.parse(`${r.date}T00:00:00+07:00`), o: r.first, h: r.high, l: r.low, c: r.last, recorded: true }));
}

export async function ihsgChart() {
    const history = await idxHistory('^JKSE', '1y');
    let yahoo = null; try { yahoo = await yahooHistory('^JKSE', '1y'); } catch {}
    let rows = []; if (storageDriver() === 'mongo') rows = (await (await sharedMongoStorage()).get('ihsg_intraday','snapshot')) || []; else try { rows = JSON.parse(await fs.readFile(snapshotFile, 'utf8')); if (!Array.isArray(rows)) rows = []; } catch {}
    const recorded = recordedCandles(rows);
    const yahooCandles = mergeIhsgOhlcv(history.points, [...(yahoo?.points || []), ...(yahoo?.partialPoints || [])]);
    const byDate = new Map(yahooCandles.map(p => [dateKey(p.t), p]));
    for (const point of recorded) if (!byDate.has(dateKey(point.t))) byDate.set(dateKey(point.t), point);
    const candles = [...byDate.values()].sort((a, b) => a.t - b.t);
    const since = recorded.length ? rows.filter(r => Number.isFinite(r.firstAt)).sort((a, b) => a.firstAt - b.firstAt)[0]?.date : null;
    return { candles, source: `${yahooCandles.length ? 'OHLC: Yahoo Finance (tertunda); penutupan: Pasardana' : 'OHLC Yahoo belum tersedia'}${since ? `; OHLC rekaman Dukun sejak ${new Date(`${since}T00:00:00+07:00`).toLocaleDateString('id-ID', {day:'numeric', month:'short', year:'numeric', timeZone:'Asia/Jakarta'})}, bukan data resmi BEI` : ''}`, officialPoints: history.points.length }; 
}
