import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { evaluateNumeric } from './scenario-criteria.js';
import { storageDriver } from './storage/index.js';
import { readSnapshot, writeSnapshot, transactSnapshot } from './storage/snapshot.js';

const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const text = (value, name) => typeof value === 'string' && value.trim() && value.length <= 4000 ? value.trim() : fail(`${name} wajib diisi`);
const timestamp = (value, name) => { const n = Date.parse(value); if (!Number.isFinite(n) || typeof value !== 'string' || !/(?:Z|[+-]\d\d:\d\d)$/.test(value)) fail(`${name} harus berupa waktu dengan zona`); return n; };
const url = value => { try { const u = new URL(value); if (['https:', 'http:'].includes(u.protocol)) return u.href; } catch {} return fail('URL sumber tidak valid'); };
const kinds = ['pemain', 'insentif', 'jebakan_komitmen', 'analogi_sejarah', 'skenario', 'tanda'];

// Indikator hanya tercentang jika pengamatan numerik, bersumber dan masih berlaku.
export function evaluateIndicators(indicators, observations, now = Date.now()) {
  return indicators.map(indicator => {
    if (indicator.kind === 'manual') return { ...indicator, met:null, observation:null };
    const o = observations?.[indicator.metric];
    const time = o && Date.parse(o.observedAt);
    let source;
    try { source = o && url(o.source); } catch { /* Data tanpa sumber adalah belum diketahui. */ }
    const valid = Number.isFinite(o?.value) && Number.isFinite(time) && time <= now && now - time <= indicator.maxAgeMs && source;
    const ops = { gt: (a,b) => a>b, gte: (a,b) => a>=b, lt: (a,b) => a<b, lte: (a,b) => a<=b };
    return { ...indicator, met: valid ? ops[indicator.operator](o.value, indicator.threshold) : null, observation: valid ? { ...o, observedAt:new Date(time).toISOString(), source } : null };
  });
}

function normalize(input, now) {
  if (!input || typeof input !== 'object') fail('Data skenario wajib diisi');
  const due = timestamp(input.dueAt, 'Tenggat');
  if (due <= now) fail('Tenggat harus di masa depan');
  const countries = (input.countries || []).map(c => ({ id:text(c.id, 'Kode negara'), name:text(c.name, 'Nama negara'), role: ['fokus','pemain','terdampak','terkait'].includes(c.role) ? c.role : fail('Peran negara tidak dikenal') }));
  if (new Set(countries.map(c=>c.id)).size !== countries.length) fail('Kode negara duplikat');
  const flows = (input.flows || []).map(f => ({ from:text(f.from,'Asal arus'), to:text(f.to,'Tujuan arus'), kind:['tekanan','konflik','dukungan'].includes(f.kind) ? f.kind : fail('Jenis arus tidak dikenal'), label:text(f.label,'Label arus') }));
  if (flows.some(f => !countries.some(c=>c.id===f.from) || !countries.some(c=>c.id===f.to))) fail('Negara arus tidak ditemukan');
  if (!Array.isArray(input.steps) || input.steps.length !== kinds.length || kinds.some(k => input.steps.filter(s=>s.kind===k).length !== 1)) fail('Enam langkah analisis wajib diisi');
  const steps = kinds.map(k => ({ kind:k, text:text(input.steps.find(s=>s.kind===k).text, `Langkah ${k}`) }));
  if (!Array.isArray(input.outcomes) || input.outcomes.length < 2 || input.outcomes.length > 20) fail('Perlu 2–20 hasil yang saling lepas');
  const outcomes = input.outcomes.map(o => ({ id:text(o.id,'ID hasil'), label:text(o.label,'Nama hasil'), criteria:text(o.criteria,'Kriteria hasil'), probability: typeof o.probability === 'number' && Number.isFinite(o.probability) && o.probability >= 0 && o.probability <= 1 ? o.probability : fail('Peluang harus antara 0 dan 1') }));
  if (new Set(outcomes.map(o=>o.id)).size !== outcomes.length || Math.abs(outcomes.reduce((n,o)=>n+o.probability,0)-1)>1e-9) fail('ID hasil harus unik dan total peluang harus 1');
  const indicators = (input.indicators || []).map(i => i.kind === 'manual' ? ({ id:text(i.id,'ID tanda'), label:text(i.label,'Nama tanda'), kind:'manual' }) : ({ id:text(i.id,'ID tanda'), label:text(i.label,'Nama tanda'), metric:text(i.metric,'Metrik tanda'), operator:['gt','gte','lt','lte'].includes(i.operator) ? i.operator : fail('Operator tanda tidak dikenal'), threshold:Number.isFinite(i.threshold) ? i.threshold : fail('Ambang tanda tidak valid'), maxAgeMs:Number.isFinite(i.maxAgeMs) && i.maxAgeMs > 0 ? i.maxAgeMs : fail('Masa berlaku tanda tidak valid') }));
  if (new Set(indicators.map(i=>i.id)).size !== indicators.length) fail('ID tanda duplikat');
  return { id:randomUUID(), topicId:text(input.topicId,'ID topik'), title:text(input.title,'Judul'), analyst:text(input.analyst,'Analis'), probabilityLabel:'Penilaian analis', createdAt:new Date(now).toISOString(), dueAt:new Date(due).toISOString(), outcomeScope:text(input.outcomeScope,'Cakupan hasil saling lepas dan menyeluruh'), scoreable:input.scoreable !== false, scoreabilityNote:input.scoreable === false ? text(input.scoreabilityNote,'Alasan belum dapat dinilai') : null, countries, flows, steps, outcomes, indicators, result:null };
}

export function createScenarioStore(file, { now = Date.now } = {}) {
  let queue = Promise.resolve();
  const lock = fn => { const task = () => storageDriver() === 'mongo' ? transactSnapshot('scenario_forecasts','snapshot',[],fn) : fn(); const next = queue.then(task, task); queue = next.catch(()=>{}); return next; };
  async function read() { if (storageDriver() === 'mongo') { const rows = await readSnapshot('scenario_forecasts','snapshot',[]); if (!Array.isArray(rows)) throw new Error('Format arsip skenario tidak valid'); return rows; } try { const rows = JSON.parse(await fs.readFile(file,'utf8')); if (!Array.isArray(rows)) throw new Error('Format arsip skenario tidak valid'); return rows; } catch (e) { if (e.code === 'ENOENT') return []; throw e; } }
  async function write(rows) { if (storageDriver() === 'mongo') return writeSnapshot('scenario_forecasts','snapshot',rows); await fs.mkdir(path.dirname(file), { recursive:true }); const tmp = `${file}.${randomUUID()}.tmp`; try { await fs.writeFile(tmp, JSON.stringify(rows,null,2)); await fs.rename(tmp,file); } finally { await fs.rm(tmp,{force:true}); } }
  return {
    async list() { const rows = await read(); const scored = rows.filter(r=>r.result); const items=rows.map(r=>({...r,assessmentStatus:r.result?'sudah dinilai':r.scoreable===false?'tidak dapat dinilai':now()<Date.parse(r.dueAt)?'belum jatuh tempo':'tidak dapat dinilai: menunggu bukti lengkap'})); return { items, report:{ total:rows.length, pending:rows.length-scored.length, scored:scored.length, meanBrier:scored.length ? scored.reduce((n,r)=>n+r.result.brier,0)/scored.length : null, scale:'0–2; lebih rendah lebih baik', note:'Setiap snapshot dinilai terpisah; revisi dapat saling berkorelasi.' } }; },
    create(input) { return lock(async () => { const row = normalize(input,now()); const rows = await read(); rows.push(row); await write(rows); return row; }); },
    attachCriteria(topicId, definition) { return lock(async () => { const rows=await read(); const matches=rows.filter(r=>r.topicId===topicId && !r.result && !r.resolutionCriteria); for(const row of matches) { row.originalOutcomeScope=row.outcomeScope; row.outcomeScope='Kriteria hasil direvisi pada 9 Desember 2026; peluang berasal dari snapshot awal.'; row.resolutionCriteria=definition; row.criteriaRecordedAt=new Date(now()).toISOString(); row.scoreable=true; row.scoreabilityNote=null; for(const outcome of row.outcomes) { outcome.originalLabel=outcome.label; outcome.criteria=definition.cases[outcome.id] || outcome.criteria; outcome.label=outcome.criteria; } } if(matches.length) await write(rows); return matches.length; }); },
    observe(input) { return lock(async () => { const rows=await read(); const row=rows.find(r=>r.id===input?.id); if (!row) throw Object.assign(new Error('Ramalan tidak ditemukan'),{status:404}); if (!row.indicators.some(i=>i.id===input.indicatorId && i.kind==='manual')) fail('Tanda manual tidak ditemukan'); if (typeof input.met !== 'boolean') fail('Status tanda harus benar atau salah'); const time=timestamp(input.observedAt,'Waktu pengamatan'); if (time>now()) fail('Pengamatan di masa depan'); const observation={ met:input.met, observedAt:new Date(time).toISOString(), source:url(input.source), note:text(input.note,'Catatan bukti') }; row.manualObservations ||= {}; row.manualObservations[input.indicatorId]=observation; await write(rows); return observation; }); },
    resolve(input) { return lock(async () => { const rows = await read(); const row = rows.find(r=>r.id===input?.id); if (!row) throw Object.assign(new Error('Ramalan tidak ditemukan'),{status:404}); if (row.result) fail('Ramalan sudah dinilai'); if (row.scoreable === false) fail('Kriteria ramalan belum dapat dinilai dengan Brier'); const current = now(); if (current < Date.parse(row.dueAt)) fail('Ramalan belum jatuh tempo'); const observed = timestamp(input.observedAt,'Waktu pengamatan'); if (observed < Date.parse(row.dueAt) || observed > current) fail('Waktu pengamatan harus setelah tenggat dan tidak di masa depan'); let computed = null; if (row.resolutionCriteria && input.evidence?.complete !== true) fail('Tidak dapat dinilai: bukti periode belum lengkap'); if (['rupiah','pangan','asch'].includes(row.topicId) && row.resolutionCriteria) { computed=evaluateNumeric(row.topicId,input.evidence); if (!computed) fail('Tidak dapat dinilai: data penilaian belum lengkap'); if(input.outcomeId !== computed.outcomeId) fail('Hasil tidak sesuai perhitungan kriteria'); } if (!row.outcomes.some(o=>o.id===input.outcomeId)) fail('Hasil tidak dikenal'); const source = url(input.source); const note = text(input.note,'Penjelasan hasil'); const brier = row.outcomes.reduce((sum,o)=>sum+(o.probability-(o.id===input.outcomeId ? 1 : 0))**2,0); row.result = { outcomeId:input.outcomeId, observedAt:new Date(observed).toISOString(), evaluatedAt:new Date(current).toISOString(), source, note, brier, ...(computed ? { numericEvidence:input.evidence, calculation:computed } : {}) }; await write(rows); return row; }); }
  };
}
