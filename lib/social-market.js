import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {storageDriver, sharedMongoStorage} from './storage/index.js';

const dir = path.resolve('.cache/social-daily');
const dayJakarta = t => new Date(t + 7 * 3600000).toISOString().slice(0, 10);
export async function saveSocialSnapshot(topic, posts, score, now = Date.now()) {
  const key = crypto.createHash('sha256').update(topic.trim().toLowerCase()).digest('hex');
  const mongo = storageDriver() === 'mongo' ? await sharedMongoStorage() : null;
  if (!mongo) await fs.mkdir(dir, { recursive:true });
  const file = path.join(dir, `${key}.json`);
  let rows = [];
  if (!mongo) try { rows = JSON.parse(await fs.readFile(file, 'utf8')); if (!Array.isArray(rows)) rows = []; } catch {}
  const day = dayJakarta(now);
  const start = Date.parse(`${day}T00:00:00+07:00`);
  // Hitungan postingan yang ditemukan, bukan volume platform sebenarnya.
  const row = { day, count:posts.filter(p => p.publishedAt >= start && p.publishedAt <= now).length, sentiment:score, observedAt:now };
  const merge = old => [...(Array.isArray(old) ? old : []).filter(r => r.day !== day), row].sort((a,b) => a.day.localeCompare(b.day)).slice(-365);
  if (mongo) rows = await mongo.update('social_daily',key,merge);
  else { rows = merge(rows); await fs.writeFile(file, JSON.stringify(rows)); }
  return rows;
}
function pearson(pairs) {
  const n = pairs.length, x = pairs.reduce((s,p) => s+p[0],0)/n, y = pairs.reduce((s,p) => s+p[1],0)/n;
  let xy=0, xx=0, yy=0;
  for (const [a,b] of pairs) { xy+=(a-x)*(b-y); xx+=(a-x)**2; yy+=(b-y)**2; }
  return xx && yy ? xy/Math.sqrt(xx*yy) : null;
}
// Uji permutasi dua sisi dengan koreksi Bonferroni 8 hipotesis (2 metrik × 4 lag).
export function marketCorrelation(snapshots, points) {
  const daily = new Map();
  for (const p of points || []) if (Number.isFinite(p.t) && p.close > 0) daily.set(dayJakarta(p.t), p.close);
  const days = [...daily.keys()].sort();
  const returns = new Map(days.slice(1).map((d,i) => [d, daily.get(d)/daily.get(days[i])-1]));
  const results=[];
  for (const metric of ['count','sentiment']) for (let lag=0; lag<=3; lag++) {
    const pairs=[];
    for (const row of snapshots) {
      const t = Date.parse(`${row.day}T00:00:00Z`) + lag * 86400000;
      const date = new Date(t).toISOString().slice(0,10), value=returns.get(date);
      if (Number.isFinite(row[metric]) && Number.isFinite(value)) pairs.push([row[metric],value]);
    }
    if (pairs.length < 30) continue;
    const r=pearson(pairs); if (r === null) continue;
    let state=0x12345678, extreme=0;
    for (let trial=0; trial<1999; trial++) {
      const shuffled=pairs.map(p=>p[1]);
      for (let i=shuffled.length-1;i>0;i--) { state=(Math.imul(state,1664525)+1013904223)>>>0; const j=state%(i+1); [shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]]; }
      const test=pearson(pairs.map((p,i)=>[p[0],shuffled[i]]));
      if (test !== null && Math.abs(test)>=Math.abs(r)) extreme++;
    }
    const p=Math.min(1, ((extreme+1)/2000)*8);
    if (p < .05) results.push({metric,lag,correlation:r,pAdjusted:p,n:pairs.length});
  }
  return results.sort((a,b)=>a.pAdjusted-b.pAdjusted);
}
