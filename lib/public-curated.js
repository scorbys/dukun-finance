import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

// File dan digest harus ditinjau kembali bersama setiap perubahan data publik.
// Sumber dinamis, arsip warga dan cache lama tidak pernah dibaca di sini.
const FILES = Object.freeze({
  scenarios: [new URL('../data/scenario-forecasts.json', import.meta.url), '6c79b14c1643b1ceb4236daec89849760b7f5d6b16ff12570931e509041873f1'],
  projections: [new URL('../data/projection-report.json', import.meta.url), 'efaf14eb6d29c5cc0c09d1ab0db764ea02cdb94e70eb3bb43ecaf87db02cbf14'],
});
const fields = (row, names) => Object.fromEntries(names.filter(k => Object.hasOwn(row, k)).map(k => [k, row[k]]));
const day = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d/.test(value) ? value.slice(0, 10) : null;
const list = (value, keys) => Array.isArray(value) ? value.filter(x => x && typeof x === 'object' && !Array.isArray(x)).map(x => fields(x, keys)) : [];

function scenario(row) {
  const item = fields(row, ['id','topicId','title','analyst','probabilityLabel','outcomeScope','scoreable','scoreabilityNote']);
  item.createdAt = day(row.createdAt); item.dueAt = day(row.dueAt);
  item.countries = list(row.countries, ['id','name','role']);
  item.flows = list(row.flows, ['from','to','kind','label']);
  item.steps = list(row.steps, ['kind','text']);
  item.outcomes = list(row.outcomes, ['id','label','criteria','originalLabel','probability']);
  item.indicators = list(row.indicators, ['id','label','kind','metric','operator','threshold','maxAgeMs']);
  item.result = row.result && typeof row.result === 'object' ? fields(row.result, ['outcomeId','brier']) : null;
  item.assessmentStatus = item.result ? 'sudah dinilai' : row.scoreable === false ? 'tidak dapat dinilai' : 'menunggu bukti lengkap';
  return item;
}
function projection(row) {
  const item = fields(row, ['kind','key','label','steps','base','price','low','high','probUp','source','baseDate','createdDate']);
  item.createdAt = day(row.createdAt);
  item.result = row.result && typeof row.result === 'object' ? fields(row.result, ['actual','actualDate','directionCorrect','insideBand','errorPct']) : null;
  return item;
}

export async function loadPublicCurated({ reader = readFile } = {}) {
  const rows = {};
  for (const [name, [file, expected]] of Object.entries(FILES)) {
    const bytes = await reader(file);
    if (!Buffer.isBuffer(bytes) || createHash('sha256').update(bytes).digest('hex') !== expected) throw new Error('Data kurasi publik berubah; perlu audit ulang');
    const parsed = JSON.parse(bytes.toString('utf8'));
    if (!Array.isArray(parsed)) throw new Error('Format data kurasi publik tidak valid');
    rows[name] = parsed;
  }
  return sanitizePublicCurated({scenarios:{items:rows.scenarios},projections:rows.projections});
}

// Snapshot yang dapat diterbitkan dibatasi pada proyeksi dari dua file yang
// telah disetujui. Digest mengikat nilainya juga, bukan hanya nama bidang.
// Bidang tambahan dibuang sebelum pemeriksaan sehingga fungsi ini idempoten.
export function sanitizePublicCurated(value) {
  if (!Array.isArray(value?.scenarios?.items) || !Array.isArray(value?.projections)) throw new Error('Snapshot kurasi tidak valid');
  const items = value.scenarios.items.map(scenario);
  const scored = items.filter(x => Number.isFinite(x.result?.brier));
  const result = {
    scenarios: { items, report: {total:items.length,pending:items.length-scored.length,scored:scored.length,meanBrier:scored.length ? scored.reduce((sum,x)=>sum+x.result.brier,0)/scored.length : null,scale:'0–2; lebih rendah lebih baik',note:'Setiap snapshot dinilai terpisah; revisi dapat saling berkorelasi.'} },
    projections: value.projections.map(projection),
  };
  const digest = createHash('sha256').update(JSON.stringify(result)).digest('hex');
  if (digest !== 'ca12373d5823a04cffe3bb3602e97b6da5805560c9788fb6b4c44d4f63ff7732') throw new Error('Snapshot kurasi berubah; perlu audit ulang');
  return result;
}

// Semua kombinasi berasal dari arsip kurasi yang sama; tidak ada pencarian bebas.
export function curatedProjectionKeys(curated) {
  const seen = new Set();
  return curated.projections.flatMap(row => {
    if (!['stock','crypto','forex'].includes(row.kind) || typeof row.key !== 'string' || !/^[A-Za-z0-9.^-]{1,32}$/.test(row.key)) return [];
    const id = `${row.kind}:${row.key}`;
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ kind:row.kind, key:row.key }];
  });
}

export function curatedProjectionReport(curated, kind, key) {
  if (!curatedProjectionKeys(curated).some(item => item.kind === kind && item.key === key)) return null;
  const rows = curated.projections.filter(row => row.kind === kind && row.key === key);
  const horizons = ['Besok','1 minggu'].map(label => {
    const relevant = rows.filter(row => row.label === label);
    const evaluated = relevant.filter(row => row.result).sort((a,b) => b.createdAt.localeCompare(a.createdAt)).slice(0,20);
    const direction = evaluated.filter(row => typeof row.result.directionCorrect === 'boolean');
    return {label,tested:evaluated.length,directionTested:direction.length,directionCorrect:direction.filter(row => row.result.directionCorrect).length,insideBand:evaluated.filter(row => row.result.insideBand).length,pending:relevant.filter(row => !row.result).length,recent:evaluated,bases:relevant.slice().sort((a,b) => b.createdAt.localeCompare(a.createdAt)).slice(0,20).map(row => ({createdAt:row.createdAt,base:row.base,baseDate:row.baseDate,description:'Harga dasar saat proyeksi dibuat',evaluated:!!row.result}))};
  });
  return {kind,key,horizons};
}
