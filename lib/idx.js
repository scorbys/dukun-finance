// Data publik Pasardana: snapshot bersama dan grafik harian yang digunakan situsnya.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cached, limiter } from './cache.js';
import { captureStockObservations } from './stock-observations.js';
import {storageDriver, sharedMongoStorage} from './storage/index.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.cache', 'idx-history');
const queue = limiter(2, 200);
const getJSON = url => queue(async () => {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Pasardana HTTP ${res.status}`);
  return res.json();
});
function tradingHours(now = Date.now()) {
  const d = new Date(now + 7 * 3600000), day = d.getUTCDay(), min = d.getUTCHours() * 60 + d.getUTCMinutes();
  return day >= 1 && day <= 5 && min >= 540 && min < 960;
}
const datePoint = (s) => Date.parse(`${String(s).slice(0, 10)}T00:00:00+07:00`);
async function saveSnapshot(rows) {
  const mongo = storageDriver() === 'mongo' ? await sharedMongoStorage() : null;
  if (!mongo) await fs.mkdir(dir, { recursive: true });
  await Promise.all(rows.filter(x => /^[A-Z0-9]{1,12}$/.test(x.Code) && x.Last > 0 && /^\d{4}-\d{2}-\d{2}/.test(x.LastDate || '')).map(async x => {
    const file = path.join(dir, `${x.Code}.json`);
    let points = []; if (!mongo) try { points = JSON.parse(await fs.readFile(file, 'utf8')); if (!Array.isArray(points)) points = []; } catch {}
    const t = datePoint(x.LastDate), close = Number(x.Last);
    const point = { t, close, open: Number(x.AdjustedOpenPrice) || close, high: Number(x.AdjustedHighPrice) || close, low: Number(x.AdjustedLowPrice) || close, volume: x.Volume != null && Number.isFinite(Number(x.Volume)) ? Number(x.Volume) : null, value: x.Value != null && Number.isFinite(Number(x.Value)) ? Number(x.Value) : null, frequency: x.Frequency != null && Number.isFinite(Number(x.Frequency)) ? Number(x.Frequency) : null };
    const merge = old => [...(Array.isArray(old) ? old : []).filter(p => p.t !== t), point].sort((a,b) => a.t - b.t).slice(-2000);
    if (mongo) await mongo.update('idx_history', x.Code, merge);
    else await fs.writeFile(file, JSON.stringify(merge(points)));
  }));
}
export function stockSnapshot() {
  return cached(`idx:snapshot:v1:${tradingHours() ? 'open' : 'closed'}`, tradingHours() ? 600000 : 21600000, async () => {
    const rows = await getJSON('https://pasardana.id/api/StockSearchResult/GetAll');
    if (!Array.isArray(rows) || !rows.length) throw new Error('Snapshot Pasardana kosong');
    await saveSnapshot(rows);
    await captureStockObservations(rows).catch(error => console.error("[rekaman saham]", error.message));
    return rows;
  });
}
async function savedHistory(code) {
  if (storageDriver() === 'mongo') return (await (await sharedMongoStorage()).get('idx_history', code)) || [];
  try { const rows = JSON.parse(await fs.readFile(path.join(dir, `${code}.json`), 'utf8')); return Array.isArray(rows) ? rows : []; } catch { return []; }
}
export function snapshotStats(points) {
  const sorted = [...points].filter(p => Number.isFinite(p.t) && p.close > 0).sort((a,b) => a.t-b.t);
  const latest = sorted.at(-1), prior = sorted.slice(-21,-1);
  const validVolumes = prior.filter(p => Number.isFinite(p.volume) && p.volume >= 0);
  const averageVolume = validVolumes.length === 20 ? validVolumes.reduce((sum,p) => sum+p.volume,0)/20 : null;
  let rising = 0;
  for (let i=sorted.length-1; i>0 && sorted[i].close > sorted[i-1].close; i--) rising++;
  return { days: sorted.length, averageVolume20: averageVolume, volumeRatio20: averageVolume > 0 && Number.isFinite(latest?.volume) ? latest.volume / averageVolume : null, risingObserved: rising };
}
export async function patternHistory(codes) {
  const result = {};
  for (const code of codes.filter(x => /^[A-Z0-9]{1,12}$/.test(x)).slice(0,50)) result[code] = snapshotStats(await savedHistory(code));
  return result;
}
export async function idxHistory(symbol, range = '1y') {
  const code = String(symbol).toUpperCase().replace(/\.JK$/, '').replace('^JKSE', 'IHSG').replace('^JKLQ45', 'LQ45');
  if (!/^[A-Z0-9]{1,12}$/.test(code)) throw new Error('Kode saham tidak valid');
  if (code === 'LQ45') return cached(`idx:lq45:v1:${tradingHours() ? 'open' : 'closed'}`, tradingHours() ? 600000 : 21600000, async () => {
    // ID 526 appears in Pasardana's own public macro table (LQ45).
    const d = await getJSON('https://pasardana.id/api/MacroData/GetChartData?fkMacroId=526&date=undefined');
    const points = (Array.isArray(d) ? d : []).map(p => ({t:datePoint(p.Date),close:Number(p.Value),open:Number(p.Open)||Number(p.Value),high:Number(p.High)||Number(p.Value),low:Number(p.Low)||Number(p.Value),volume:0})).filter(p=>Number.isFinite(p.t)&&p.close>0);
    if (!points.length) throw new Error('Riwayat LQ45 Pasardana kosong');
    return {symbol:'^JKLQ45',name:'LQ45',currency:'IDR',points,lastUpdate:points.at(-1).t,source:'Pasardana',sourceDate:new Date(points.at(-1).t).toISOString()};
  });
  if (code === 'IHSG') return cached(`idx:ihsg:${range}:${tradingHours() ? 'open' : 'closed'}`, tradingHours() ? 600000 : 21600000, async () => {
    const period = range === '2y' ? '3Y' : '1Y';
    const d = (await getJSON(`https://rakjelapi.pasardana.id/api/v1/macro/ihsg/chart?period=${period}`)).data;
    const points = (d?.chart_data || []).map(p => ({t:datePoint(p.Date),close:Number(p.Value),open:Number(p.Value),high:Number(p.Value),low:Number(p.Value),volume:0,reportHistorical:true})).filter(p=>Number.isFinite(p.t)&&p.close>0);
    if (!points.length) throw new Error('Riwayat IHSG Pasardana kosong');
    const result = {symbol:'^JKSE',name:'IHSG',currency:'IDR',points,lastUpdate:Date.parse(d.last_date),source:'Pasardana',sourceDate:d.last_date,previousClose:d.previous_close};
    const { captureIhsgObservation } = await import('./ihsg-chart.js');
    await captureIhsgObservation(result).catch(() => {});
    return result;
  }).then(result => ({...result, points:result.points.map(p => ({...p, reportHistorical:true}))}));
  const snapshot = (await stockSnapshot()).find(x => x.Code === code);
  if (!snapshot) throw new Error(`Kode ${code} tidak ditemukan di Pasardana`);
  let remote;
  try {
    remote = await cached(`idx:history:${code}`, 12*3600000, async () => {
      const d = await getJSON(`https://pasardana.id/api/StockData/GetStockDataPlot?code=${encodeURIComponent(code)}`);
      const points = (d.Returns || []).map(p=>({t:datePoint(p.Date),close:Number(p.Close),open:Number(p.Open),high:Number(p.High),low:Number(p.Low),volume:Number(p.Volume)||0,reportHistorical:true})).filter(p=>Number.isFinite(p.t)&&p.close>0);
      if (!points.length) throw new Error(`Riwayat ${code} Pasardana kosong`);
      return points;
    });
  } catch { remote = []; }
  const combined = new Map(remote.map(p=>[p.t,p]));
  for (const p of await savedHistory(code)) {
    const historical = combined.get(p.t);
    combined.set(p.t, {...p, reportHistorical: !!historical, reportClose: historical?.close});
  }
  const points = [...combined.values()].sort((a,b)=>a.t-b.t);
  if (!points.length) throw new Error(`Riwayat ${code} belum tersedia`);
  return {symbol:`${code}.JK`,name:snapshot.Name,currency:'IDR',points,lastUpdate:datePoint(snapshot.LastDate),source:'Pasardana',sourceDate:snapshot.LastDate,previousClose:snapshot.PrevClosingPrice};
}

/** Pasardana lebih dulu; Yahoo hanya cadangan bila data publik tidak tersedia. */
export async function stockHistory(symbol, range = '1y') {
  try { return await idxHistory(symbol, range); }
  catch (primaryError) {
    const { yahooHistory } = await import('./sources.js');
    try { return { ...await yahooHistory(symbol, range), source: 'Yahoo Finance' }; }
    catch { throw primaryError; }
  }
}

/** Ambil snapshot berkala selama jam bursa; cache tetap menyatukan semua pemanggil. */
export function startIdxSnapshots() {
  stockSnapshot().then(saveSnapshot).catch(error => console.error('[Pasardana snapshot]', error.message));
  const timer = setInterval(() => {
    if (tradingHours()) {
      stockSnapshot().catch(error => console.error('[Pasardana snapshot]', error.message));
      stockHistory('^JKSE', '1y').catch(error => console.error('[IHSG snapshot]', error.message));
    }
  }, 10 * 60_000);
  timer.unref();
  return timer;
}
