import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { readFoodHistory } from './food-history.js';
import { storageDriver, sharedMongoStorage } from './storage/index.js';
import { sealEvidence, openEvidence, expireEvidence } from './evidence-crypto.js';

const FILE = path.resolve('data', 'citizen-evidence.json');
const patterns = [['tapioka', /\b(tapioka|aci)\b/i], ['singkong', /\b(singkong|ubi kayu)\b/i], ['terigu', /\b(terigu|gandum)\b/i], ['kedelai', /\b(kedelai|kedele)\b/i], ['tahu', /\b(tahu|tempe)\b/i], ['beras', /\bberas\b/i], ['cabai', /\b(cabai|cabe)\b/i], ['minyak goreng', /\bminyak goreng\b/i], ['telur', /\btelur\b/i], ['gula', /\bgula\b/i], ['tepung', /\btepung\b/i]];
export function detectCommodity(text) { return patterns.find(([,re]) => re.test(text))?.[0] || ''; }
// Hanya membaca teks yang ditempel; ukuran kemasan yang tidak diketahui tidak ditebak.
export function extractPrices(text) {
  const amount = '(?:Rp\\s*)?[0-9][0-9.,]*(?:\\s*(?:ribu|rb|juta|jt|k)(?![a-z]))?';
  const unit = '(?:\\s*(?:/|per\\s+)(?:[0-9]+\\s*)?(?:kg|kilogram|gram|g|liter|l|zak|sak|karung|dus|pack|butir))?';
  const re = new RegExp(`(${amount})(${unit})`, 'gi');
  const items = [];
  for (const m of text.matchAll(re)) {
    const raw = m[1], unitText = m[2].trim();
    const suffix = /(?:ribu|rb|juta|jt|k)\s*$/i.exec(raw)?.[0].trim().toLowerCase();
    const digits = raw.replace(/^Rp\s*/i, '').replace(/\s*(?:ribu|rb|juta|jt|k)\s*$/i, '');
    const value = Number(digits.replace(/\./g, '').replace(',', '.')) * (['rb','ribu','k'].includes(suffix) ? 1000 : ['jt','juta'].includes(suffix) ? 1000000 : 1);
    if (!Number.isFinite(value) || value <= 0 || (!/^rp/i.test(raw) && !suffix && !unitText && value < 10000)) continue;
    const before = text.slice(Math.max(0, m.index - 15), m.index);
    if (/\b(?:th|tahun)\s*$/i.test(before)) continue;
    const u = /(?:\/|per\s+)(?:\s*(\d+)\s*)?(kg|kilogram|gram|g|liter|l|zak|sak|karung|dus|pack|butir)/i.exec(unitText);
    const unitName = u ? ({kilogram:'kg',g:'gram',l:'liter'})[u[2].toLowerCase()] || u[2].toLowerCase() : null;
    items.push({value, unit:unitName, quantity:u ? Number(u[1] || 1) : null, start:m.index, end:m.index + m[0].length});
  }
  const result = [];
  for (let i=0; i<items.length; i++) {
    const x=items[i], y=items[i+1], between=y ? text.slice(x.end,y.start) : '';
    const pair = y && /(?:jadi|naik\s+(?:jadi|ke)|ke|→|->|hari\s+ini)/i.test(between) && between.length < 45;
    const unitName = x.unit || (pair ? y.unit : null), quantity = x.unit ? x.quantity : pair ? y.quantity : null;
    const afterUnit = pair ? y.unit || unitName : null, afterQuantity = pair ? y.quantity || quantity : null;
    const normal = (value, u, q) => u === 'kg' ? value / q : u === 'gram' ? value * 1000 / q : ['zak','sak','karung'].includes(u) ? value / 25 : null;
    const beforeKg=normal(x.value,unitName,quantity), afterKg=pair ? normal(y.value,afterUnit,afterQuantity) : null;
    result.push({value:x.value, unit:unitName, quantity, perKg:beforeKg, assumption:['zak','sak','karung'].includes(unitName) || ['zak','sak','karung'].includes(afterUnit) ? 'Asumsi 25 kg per sak; ukuran belum diverifikasi' : null, after:pair ? {value:y.value,unit:afterUnit,quantity:afterQuantity,perKg:afterKg} : null, changePct:pair && unitName === afterUnit && quantity === afterQuantity ? (y.value/x.value-1)*100 : null});
    if (pair) i++;
  }
  return result;
}
export function extractPrice(text) { const x=extractPrices(text)[0]; return x ? {value:x.after?.value || x.value, unit:x.after?.unit || x.unit || 'satuan tidak diketahui'} : null; }
export function foodClaims(entry) {
  if (!detectCommodity(entry.commodity || '')) return [];
  return [...extractPrices(entry.text || '').map(x => ({...x, origin:'Teks postingan'})), ...extractPrices(entry.note || '').map(x => ({...x, origin:'Catatan pengguna'}))].filter(x => ['kg','liter'].includes(x.unit) && (!x.after || ['kg','liter'].includes(x.after.unit)));
}
export const PLATFORMS = ['Threads', 'Instagram', 'Stockbit', 'X', 'Facebook', 'TikTok', 'YouTube', 'Berita/Media', 'Lainnya'];
const invalid = message => Object.assign(new Error(message), {status:400});
export function readEvidence(file = FILE) { try { const rows = JSON.parse(fs.readFileSync(file,'utf8')); if (!Array.isArray(rows)) throw new Error('format'); return rows; } catch (e) { if (e.code === 'ENOENT') return []; throw new Error('Arsip bukti tidak dapat dibaca'); } }
function applyEvidence(rows, body) {
  const id = String(body.id || ''), index = rows.findIndex(x => x.id === id);
  if (body.action === 'delete') { if (index < 0) throw invalid('Bukti tidak ditemukan'); rows.splice(index,1); }
  else if (body.action === 'link') {
    if (index < 0 || typeof body.articleId !== 'string' || !body.articleId || body.articleId.length > 4000) throw invalid('Bukti atau berita tidak valid');
    const ids = new Set(rows[index].impactIds || []); body.linked ? ids.add(body.articleId) : ids.delete(body.articleId); rows[index].impactIds = [...ids];
  } else if (body.action === 'save') {
    if (id && index < 0) throw invalid('Bukti tidak ditemukan');
    if (String(body.text || '').length > 20000 || String(body.url || '').length > 2000 || String(body.account || '').length > 200 || String(body.commodity || '').length > 100 || String(body.note || '').length > 2000) throw invalid('Panjang isian melebihi batas');
    const text = String(body.text || '').trim().slice(0,20000), date = String(body.date || ''), account = String(body.account || '').trim().slice(0,200), commodity = String(body.commodity || '').trim().slice(0,100), url = String(body.url || '').trim().slice(0,2000);
    if (!text || !account || !commodity || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) throw invalid('Tanggal, akun, teks dan komoditas wajib diisi dengan benar');
    const platform = String(body.platform || 'Lainnya');
    if (!PLATFORMS.includes(platform)) throw invalid('Platform tidak dikenal');
    if (url) { let parsed; try { parsed = new URL(url); } catch { throw invalid('Tautan tidak valid'); } if (!['http:', 'https:'].includes(parsed.protocol)) throw invalid('Tautan tidak valid'); }
    if (url && rows.some(x => x.id !== id && x.url === url)) throw invalid('Tautan ini sudah ada di arsip');
    const verification = body.verification || (index >= 0 ? rows[index].verification : '') || 'Belum dicek';
    if (!['Belum dicek','Terverifikasi','Disangkal','Opini','Konteks terverifikasi'].includes(verification)) throw invalid('Status verifikasi tidak dikenal');
    const entry = {id:id || crypto.randomUUID(), date, account, text, commodity, url, platform, verification, region:String(body.region || '').trim().slice(0,200), note:String(body.note || '').trim().slice(0,2000), price:foodClaims({commodity,text})[0] || null, impactIds: index < 0 ? [] : rows[index].impactIds || []};
    if (index < 0) rows.unshift(entry); else rows[index] = entry;
  } else throw invalid('Tindakan tidak dikenal');
  return rows;
}
export function mutateEvidence(body, file = FILE) {
  const rows = applyEvidence(readEvidence(file), body);
  fs.mkdirSync(path.dirname(file), {recursive:true}); const tmp = `${file}.${crypto.randomUUID()}.tmp`; fs.writeFileSync(tmp,JSON.stringify(rows,null,2),{mode:0o600}); fs.renameSync(tmp,file); return rows;
}
export async function readEvidenceAsync({ reveal = false } = {}) {
  if (storageDriver() === 'file') return readEvidence();
  const rows = await (await sharedMongoStorage()).list('citizen_evidence');
  if (!reveal || process.env.VERCEL) return rows.map(({sealed, ...safe}) => safe);
  return rows.map(row => row.sealed ? openEvidence(row) : row);
}
export async function mutateEvidenceAsync(body) {
  if (storageDriver() === 'file') return mutateEvidence(body);
  const store = await sharedMongoStorage();
  if (body.action === 'delete') {
    if (!body.id || !(await store.remove('citizen_evidence', String(body.id)))) throw invalid('Bukti tidak ditemukan');
  } else {
    let rows = [];
    if (body.id) {
      if (process.env.VERCEL) throw invalid('Penyuntingan bukti hanya tersedia secara lokal');
      const current = await store.get('citizen_evidence', String(body.id));
      if (!current?.sealed) throw invalid('Bukti tidak tersedia untuk disunting');
      rows = [openEvidence(current)];
    }
    const updated = applyEvidence(rows, body)[0];
    const sealed = sealEvidence(updated);
    await store.put('citizen_evidence', sealed.id, sealed);
  }
  return readEvidenceAsync({reveal: !process.env.VERCEL});
}
export async function purgeExpiredEvidence(now = Date.now()) {
  if (storageDriver() !== 'mongo') return 0;
  const store = await sharedMongoStorage();
  let count = 0;
  for (const row of await store.list('citizen_evidence')) {
    const expired = expireEvidence(row, now);
    if (row.sealed && !expired.sealed) { await store.put('citizen_evidence', row.id, expired); count++; }
  }
  return count;
}
const officialNames = { terigu:'Tepung Terigu (Curah)', kedelai:'Kedelai Biji Kering (Impor)', 'minyak goreng':'Minyak Goreng Curah', telur:'Telur Ayam Ras', gula:'Gula Konsumsi' };
export function comparisons(entry, official, regional, history = readFoodHistory(JSON.stringify({provinceId:'',cityId:'',level:'3'}))) {
  const out = [];
  const name = officialNames[entry.commodity];
  const item = name && official.find(x => x.name.toLowerCase() === name.toLowerCase());
  const price = item && history[item.id]?.[entry.date];
  if (price > 0) out.push({source:'BPN nasional', name:item.name, date:entry.date, value:price, unit:item.unit});
  for (const x of regional) if (x.date === entry.date && x.name.toLowerCase() === entry.commodity.toLowerCase()) out.push({source:'SIMPASAR Cianjur', name:x.name, date:x.date, value:x.price, unit:x.unit});
  return out;
}
