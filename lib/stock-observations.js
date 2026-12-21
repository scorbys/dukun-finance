// Rekaman cuplikan sendiri: tidak mengklaim harga pembukaan/tertinggi resmi bursa.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { storageDriver } from './storage/index.js';
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.cache', 'stock-observed.json');
const dateKey = t => new Date(t).toLocaleDateString('en-CA', {timeZone:'Asia/Jakarta'});
export function updateStockObservations(data, rows, now) {
  const local = new Date(now + 7 * 3600000), day = local.getUTCDay(), minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  if (day < 1 || day > 5 || minute < 540 || minute >= 960) return data;
  const date = dateKey(now), next = {...data};
  for (const row of rows) {
    const code = row.Code, price = Number(row.Last);
    if (!/^[A-Z0-9]{1,12}$/.test(code || '') || !Number.isFinite(price) || price <= 0 || String(row.LastDate || '').slice(0,10) !== date) continue;
    const points = Array.isArray(next[code]) ? next[code] : [];
    const previous = points.find(x => x.date === date);
    const item = previous ? {...previous, high:Math.max(previous.high,price), low:Math.min(previous.low,price), last:price, lastAt:now} : {date,first:price,high:price,low:price,last:price,firstAt:now,lastAt:now};
    next[code] = [...points.filter(x => x.date !== date),item].sort((a,b)=>a.date.localeCompare(b.date)).slice(-2000);
  }
  return next;
}
let mongoStorage;
const getMongoStorage = () => mongoStorage ||= import('./storage/index.js').then(({createMongoStorage}) => createMongoStorage());
let queue = Promise.resolve();
export function captureStockObservations(rows, now = Date.now()) {
  const job = queue.then(async () => {
    if (storageDriver() === 'mongo') {
      const storage = await getMongoStorage();
      for (const row of rows) {
        const code = row.Code;
        if (!/^[A-Z0-9]{1,12}$/.test(code || '') || !Object.hasOwn(updateStockObservations({}, [row], now), code)) continue;
        await storage.update('stock_observations', code, points => {
          const data = {[code]: Array.isArray(points) ? points : []};
          return updateStockObservations(data, [row], now)[code];
        });
      }
      return;
    }
    let data = {}; try { data = JSON.parse(await fs.readFile(file,'utf8')); } catch {}
    const next = updateStockObservations(data,rows,now);
    if (next === data) return;
    await fs.mkdir(path.dirname(file),{recursive:true});
    const temp = `${file}.tmp`;
    await fs.writeFile(temp,JSON.stringify(next));
    await fs.rename(temp,file);
  });
  queue = job.catch(() => {}); return job;
}
export async function recordedStockCandles(code) {
  if (!/^[A-Z0-9]{1,12}$/.test(code)) return [];
  await queue;
  let points;
  if (storageDriver() === 'mongo') points = await (await getMongoStorage()).get('stock_observations', code);
  else { let data = {}; try { data = JSON.parse(await fs.readFile(file,'utf8')); } catch {} points = data[code]; }
  return (Array.isArray(points) ? points : []).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') && [x.first,x.high,x.low,x.last].every(Number.isFinite) && x.low > 0 && x.high >= Math.max(x.first,x.last) && x.low <= Math.min(x.first,x.last)).map(x=>({t:Date.parse(`${x.date}T00:00:00+07:00`),o:x.first,h:x.high,l:x.low,c:x.last}));
}
