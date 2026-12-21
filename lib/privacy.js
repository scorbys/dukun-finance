import { safeProvince } from './evidence-crypto.js';
// Respons publik hanya berisi hitungan dan statistik, bukan isi kiriman warga.
export function aggregateEvidence(rows) {
  const groups = new Map();
  for (const row of rows) {
    const issue = String(row.commodity || '').toLowerCase();
    const safeIssue = ['tapioka','singkong','terigu','kedelai','tahu','beras','cabai','minyak goreng','telur','gula','tepung'].includes(issue) ? issue : 'lainnya';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(row.date || '') ? row.date : 'tidak diketahui';
    const source = ['Threads','Instagram','Stockbit','X','Facebook','TikTok','YouTube','Berita/Media','Lainnya'].includes(row.platform) ? row.platform : 'Lainnya';
    const region = safeProvince(row.region);
    const key = JSON.stringify([safeIssue,date,source,region]);
    const item = groups.get(key) || {issue:safeIssue,date,source,region,count:0,actors:new Set()};
    item.count++; if (/^[a-f0-9]{16}$/.test(row.actorId || '')) item.actors.add(row.actorId); groups.set(key,item);
  }
  return {items:[...groups.values()].map(({actors,...item}) => item.count < 5 || actors.size < 5 ? {...item,count:'<5',uniqueActors:'<5'} : {...item,uniqueActors:actors.size}),anonymous:true};
}
export function publicData(value) {
  if (Array.isArray(value)) return value.map(publicData);
  if (typeof value === 'string') return value.replace(/https?:\/\/(?:www\.)?(?:threads\.net|threads\.com|x\.com|twitter\.com|instagram\.com|tiktok\.com|facebook\.com)\/[^\s)]+/gi, '[tautan disembunyikan]').replace(/(^|\s)@[a-z0-9_.]+/gi, '$1[akun disembunyikan]');
  if (!value || typeof value !== 'object') return value;
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === 'posts' || key === 'echo' || key === 'voices') { result[key] = []; continue; }
    if (key === 'origins') { result[key] = {narratives:[], coordinationShare:Number(item?.coordinationShare)||0, verdict:'Rincian kiriman hanya tersedia bagi pengelola.'}; continue; }
    if (key === 'network' || key === 'insights' || key === 'actorId' || key === 'sealed') continue;
    if (value.accountType === 'warga' && ['text','author','account','url','link'].includes(key)) continue;
    result[key] = publicData(item);
  }
  return result;
}
