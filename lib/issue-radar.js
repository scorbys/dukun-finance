import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import {storageDriver, sharedMongoStorage} from './storage/index.js';

// Categories are deliberately bounded: keyword matches are observations, not claims.
export const TOPICS = [
  {id:'rupiah', label:'Rupiah dan kurs', pattern:/\b(rupiah|jisdor|usd[\s/]*idr)\b/i, query:'rupiah'},
  {id:'lcs', label:'Laut Natuna Utara', pattern:/\b(natuna|laut cina selatan|laut china selatan)\b/i, query:'natuna'},
  {id:'pangan', label:'Harga pangan', pattern:/\b(pangan|kedelai|tapioka|singkong|terigu|tahu|tempe|beras|cabai|cabe|telur|minyak goreng)\b/i, query:'kedelai'},
  {id:'ltj', label:'Logam tanah jarang', pattern:/\b(logam tanah jarang|rare earth|ltj)\b/i, query:'rare earth'},
  {id:'msci', label:'MSCI dan IHSG', pattern:/\b(msci|ihsg)\b/i, query:'IHSG'},
  {id:'danantara', label:'Danantara dan BUMN', pattern:/\b(danantara|bumn)\b/i, query:'danantara'},
  {id:'bbm', label:'Harga BBM', pattern:/\b(bbm|pertalite|pertamax|bahan bakar minyak)\b/i, query:'BBM'},
  {id:'asch', label:'Hubungan AS–China', pattern:/\b(perang dagang|amerika.{0,40}(china|tiongkok)|(?:china|tiongkok).{0,40}amerika|trump.{0,40}(china|tiongkok))\b/i, query:'perang dagang'},
  {id:'pajak', label:'Pajak dan rekening', pattern:/\b(pajak|coretax|pph|ppn|djp)\b/i, query:'pajak'},
  {id:'kesehatan', label:'Kesehatan dan BPJS', pattern:/\b(bpjs|puskesmas|kesehatan)\b/i, query:'BPJS'},
  {id:'pekerjaan', label:'Pekerjaan dan daya beli', pattern:/\b(phk|daya beli|kelas menengah|upah minimum|ump|umr)\b/i, query:'PHK'},
];
const dateKey = t => new Date(t + 7*3600000).toISOString().slice(0,10);
const normal = s => String(s || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
// A BBM scenario concerns Indonesian retail fuel policy, not product launches or foreign crises.
export function domesticFuelObservation(text) {
  const s=normal(text);
  if (/\b(peluncuran|luncurkan|meluncurkan|skutik|motor baru|mobil baru|iklan|promosi)\b/.test(s)) return false;
  const local=/\b(indonesia|pertalite|pertamax|pertamina|esdm|solar subsidi|subsidi bbm|harga bbm|kuota bbm|blt bbm)\b/.test(s);
  const policy=/\b(harga|subsidi|pertalite|pertamax|solar|pertamina|esdm|kuota|blt|tarif|pemerintah|kebijakan)\b/.test(s);
  if (/\b(iran|israel|china|tiongkok|amerika|eropa|ukraina)\b/.test(s) && !/\b(indonesia|pertamina|esdm|pertalite|pertamax)\b/.test(s)) return false;
  return local && policy;
}
const safeUrl = s => { try { const u=new URL(s); return ['http:','https:'].includes(u.protocol)?u.href:null; } catch { return null; } };
const parseTime = v => typeof v === 'number' ? v : Date.parse(v);
const mediaGroup = source => { const s=normal(source); if (/antara/.test(s)) return 'antara'; if (/kompas|kontan|tribun/.test(s)) return 'kompas'; if (/detik|cnn indonesia|cnbc indonesia/.test(s)) return 'transmedia'; if (/tempo/.test(s)) return 'tempo'; if (/liputan6|merdeka com/.test(s)) return 'emtek'; if (/republika/.test(s)) return 'republika'; if (/bisnis indonesia|bisnis com/.test(s)) return 'bisnis'; if (/katadata/.test(s)) return 'katadata'; return null; };
const sentiment = text => { const s=normal(text); const up=(s.match(/\b(naik|mahal|krisis|turun|merosot|phk|ancaman|sulit)\b/g)||[]).length; const good=(s.match(/\b(membaik|tumbuh|pulih|stabil)\b/g)||[]).length; return up>good?'tekanan':good>up?'membaik':'netral'; };
// Discovery only proposes repeated economic phrases reported by three known media groups.
// A phrase starts collecting its own baseline when first observed; older days are unknown.
function discoverTopics(records) {
  const phrases = new Map();
  const stop = new Set('yang dan dari untuk dengan pada dalam akan ini itu di ke oleh soal agar atau usai tahun indonesia pemerintah terbaru resmi hingga jadi setelah saat ada jadi bagaimana'.split(' '));
  const relevant = /\b(ekonomi|kebijakan|pemerintah|pasar|harga|pajak|investasi|bank|kredit|anggaran|energi|industri|perdagangan|impor|ekspor|subsidi|bursa|rupiah|saham|inflasi|pekerja|upah)\b/i;
  for (const r of records) {
    if (r.type !== 'Berita' || !r.group || !relevant.test(r.text)) continue;
    const words = normal(r.text).split(' ');
    const seen = new Set();
    for (let i = 0; i < words.length - 1; i++) {
      const pair = words.slice(i, i + 2);
      if (pair.some(w => w.length < 3 || stop.has(w) || /^\d+$/.test(w))) continue;
      seen.add(pair.join(' '));
    }
    for (const phrase of seen) {
      const entry = phrases.get(phrase) || { groups:new Set(), titles:new Set() };
      entry.groups.add(r.group); entry.titles.add(normal(r.text)); phrases.set(phrase, entry);
    }
  }
  return [...phrases].filter(([,v]) => v.groups.size >= 3 && v.titles.size >= 3)
    .sort((a,b) => b[1].groups.size-a[1].groups.size || b[1].titles.size-a[1].titles.size)
    .slice(0, 20).map(([phrase]) => ({id:`discovery-${createHash('sha256').update(phrase).digest('hex').slice(0,12)}`,label:phrase[0].toUpperCase()+phrase.slice(1),query:phrase,pattern:new RegExp(`\\b${phrase}\\b`,'i')}));
}
export function buildRadar({news=[], evidence=[], social=[], events=[], history=[], now=Date.now()}) {
  const start=now-72*3600000, today=dateKey(now);
  const records = [
    ...news.map(n=>({text:n.title, extra:n.summary, time:parseTime(n.publishedAt), source:n.source || 'Media tidak diketahui', key:`news:${normal(n.source)}`, group:mediaGroup(n.source), url:safeUrl(n.link), type:'Berita'})),
    ...evidence.map(e=>({text:e.text, extra:e.topic || e.commodity, time:parseTime(`${String(e.date || '').slice(0,10)}T00:00:00+07:00`), source:'Arsip bukti warga', key:'citizen:archive', url:null, type:'Bukti warga'})),
    ...social.map(p=>({text:p.text, time:parseTime(p.publishedAt), source:p.platform, key:`social:${normal(p.platform)}`, url:null, type:'Medsos'})),
    ...events.map(e=>({text:e.title,extra:e.description,time:parseTime(`${e.date}T12:00:00+07:00`),source:'Peristiwa',key:'events:curated',url:`/#peristiwa/${encodeURIComponent(e.id)}`,type:'Peristiwa'})),
  ].filter(r=>r.text && Number.isFinite(r.time) && r.time>=start && r.time<=now && r.key && !r.key.endsWith(':'));
  const recordKey = r => `${r.key}:${normal(r.text)}`;
  const unique = list => [...new Map(list.map(r=>[recordKey(r),r])).values()];
  const match = topic => unique(records.filter(r=>topic.pattern.test(`${r.text} ${r.extra || ''}`) && (topic.id !== 'bbm' || domesticFuelObservation(`${r.text} ${r.extra || ''}`))));
  const groups = TOPICS.map(topic=>({topic,matched:match(topic),relatedTopicIds:[]}));
  for (const topic of discoverTopics(records)) {
    const matched=match(topic), newsKeys=new Set(matched.filter(r=>r.type==='Berita').map(recordKey));
    const overlaps=groups.filter(g=>!g.topic.id.startsWith('discovery-')).map(g=>({group:g, shared:g.matched.filter(r=>r.type==='Berita' && newsKeys.has(recordKey(r))).length})).sort((a,b)=>b.shared-a.shared);
    const best=overlaps[0];
    if (newsKeys.size && best?.shared / newsKeys.size >= 0.5) {
      best.group.matched=unique([...best.group.matched,...matched]);
    } else {
      // Only connect an unmerged discovery when several of its articles match the scenario.
      const relatedTopicIds=overlaps.filter(o=>o.shared>=2 && o.shared/newsKeys.size>=0.25).map(o=>o.group.topic.id);
      groups.push({topic,matched,relatedTopicIds});
    }
  }
  const items=groups.map(({topic,matched,relatedTopicIds})=>{
    const recent=matched.filter(r=>r.time>=now-24*3600000); const previous=history.filter(h=>h.day<today && h.complete && h.version===2 && Number.isFinite(h.counts?.[topic.id])).sort((a,b)=>b.day.localeCompare(a.day));
    const average=n=>{ const days=Array.from({length:n},(_,i)=>dateKey(now-(i+1)*86400000)); const rows=days.map(day=>previous.find(h=>h.day===day)); return rows.every(Boolean) ? rows.reduce((s,h)=>s+h.counts[topic.id],0)/n : null; };
    const baselineDays=Array.from({length:7},(_,i)=>dateKey(now-(i+1)*86400000)).findIndex(day=>!previous.some(h=>h.day===day));
    const mean7=average(7),mean30=average(30), ratio=mean7 !== null && mean7>0 ? recent.length/mean7 : null;
    const sources=new Set(recent.filter(r=>r.type==='Berita' && r.group).map(r=>r.group)); const eligible=ratio!==null && ratio>=2 && recent.length>=3 && sources.size>=3;
    const counts={tekanan:0,membaik:0,netral:0}; recent.forEach(r=>counts[sentiment(r.text)]++);
    const toReferences = list => list.filter(r=>(r.type==='Berita'||r.type==='Peristiwa') && (topic.id!=='bbm' || domesticFuelObservation(`${r.text} ${r.extra || ''}`))).sort((a,b)=>b.time-a.time).slice(0,5).map(r=>({title:r.text,source:r.source,url:r.url,publishedAt:new Date(r.time).toISOString(),type:r.type}));
    const relatedReferences=Object.fromEntries(relatedTopicIds.map(id=>[id,toReferences(matched.filter(r=>TOPICS.find(t=>t.id===id)?.pattern.test(`${r.text} ${r.extra || ''}`) && (id !== 'bbm' || domesticFuelObservation(`${r.text} ${r.extra || ''}`))))]));
    return {id:topic.id,label:topic.label,query:topic.query,relatedTopicIds,relatedReferences,count:recent.length,window72:matched.length,sources:sources.size,average7:mean7,average30:mean30,baselineDays:baselineDays<0?7:baselineDays,ratio,eligible,sentiment:counts,history:history.filter(h=>h.day<today).sort((a,b)=>a.day.localeCompare(b.day)).slice(-6).map(h=>({day:h.day,count:h.complete && h.version===2 && Number.isFinite(h.counts?.[topic.id])?h.counts[topic.id]:null})).concat([{day:today,count:recent.length}]), references:toReferences(matched), hasEvidence:matched.some(r=>r.type==='Bukti warga')};
  }).filter(x=>x.window72>0).sort((a,b)=>b.count-a.count || b.sources-a.sources);
  return {generatedAt:new Date(now).toISOString(),day:today,items,baselineDays:history.filter(h=>h.day<today&&h.complete).length};
}
export function createRadarStore(file, deps, {now=Date.now}={}) {
 let active=null, approvalQueue=Promise.resolve();
 async function read(){if(storageDriver()==='mongo') return (await (await sharedMongoStorage()).get('issue_radar','snapshot')) || {history:[],latest:null,candidates:[]};try{return JSON.parse(await fs.readFile(file,'utf8'))}catch(e){if(e.code==='ENOENT')return {history:[],latest:null,candidates:[]};throw e}}
 async function write(data){if(storageDriver()==='mongo') return (await sharedMongoStorage()).put('issue_radar','snapshot',data);await fs.mkdir(path.dirname(file),{recursive:true});const tmp=`${file}.${randomUUID()}.tmp`;try{await fs.writeFile(tmp,JSON.stringify(data,null,2));await fs.rename(tmp,file)}finally{await fs.rm(tmp,{force:true})}}
 async function refresh(){if(active)return active;active=(async()=>{const state=await read(),time=now();const feed=await deps.news(); const initial=buildRadar({news:feed.items,evidence:await deps.evidence(),events:deps.events(),history:state.history,now:time}); let social=[],socialStatus='belum tersedia'; const query=initial.items.length ? 'Indonesia' : null; if(query){const result=await Promise.allSettled([deps.mastodon(query),deps.bluesky(query)]);social=result.flatMap(r=>r.status==='fulfilled'&&Array.isArray(r.value)?r.value:[]);socialStatus=result.map((r,i)=>`${i?'Bluesky':'Mastodon'}: ${r.status==='fulfilled'?'tersedia':'tidak tersedia'}`).join(' · ')}
 const latest=buildRadar({news:feed.items,evidence:await deps.evidence(),social,events:deps.events(),history:state.history,now:time});latest.sourcesStatus={news:feed.errors?.length?`Sebagian sumber berita gagal (${feed.errors.length})`:'tersedia',newsErrors:(feed.errors || []).map(e=>({source:e.source || 'Tidak diketahui',error:e.error || 'Tidak tersedia'})),social:socialStatus};
 // Only comparable complete collections form the baseline.
 const complete= !(feed.errors?.length) && !socialStatus.includes('tidak tersedia');const counts=Object.fromEntries([...new Set([...TOPICS.map(t=>t.id),...state.history.flatMap(h=>Object.keys(h.counts || {}).filter(id=>id.startsWith('discovery-'))),...latest.items.filter(i=>i.id.startsWith('discovery-')).map(i=>i.id)])].map(id=>[id,latest.items.find(i=>i.id===id)?.count || 0]));
 state.history=[...state.history.filter(h=>h.day!==latest.day),{day:latest.day,complete,version:2,counts}].slice(-60);state.latest=latest;await write(state);return latest})().finally(()=>{active=null});return active}
 return {async get(){const s=await read();return {...(s.latest || {items:[],generatedAt:null,baselineDays:0}),candidates:s.candidates || [],refreshing:!!active}},refresh,async candidate(id){const s=await read(),item=s.latest?.items.find(x=>x.id===id);if(!item?.eligible)throw Object.assign(new Error('Kandidat memerlukan lonjakan ≥2×, 7 hari pembanding dan 3 sumber independen.'),{status:400});const existing=s.candidates.find(c=>c.id===id);if(existing)return existing;const due=new Date(now()+90*86400000).toISOString();const c={id,title:`Bagaimana perkembangan ${item.label.toLowerCase()} hingga tenggat?`,createdAt:new Date(now()).toISOString(),dueAt:due,status:'Kandidat — kriteria belum disetujui',players:'Pemerintah, pelaku pasar dan pihak terkait; perlu ditinjau',outcomes:['A · Kondisi membaik — ambang dan sumber perlu ditetapkan','B · Kondisi relatif tetap — ambang dan sumber perlu ditetapkan','C · Tekanan meningkat — ambang dan sumber perlu ditetapkan'],references:item.references};s.candidates.push(c);await write(s);return c},
 approve(id,input,scenarios){
   const run=async()=>{
   const s=await read(),candidate=(s.candidates || []).find(c=>c.id===id);
   const fail=message=>{throw Object.assign(new Error(message),{status:400})};
   if(!candidate)fail('Kandidat tidak ditemukan');
   if(candidate.snapshotId)fail('Kandidat sudah disetujui');
   if(input?.approved !== true)fail('Persetujuan eksplisit wajib diberikan');
   if(!Array.isArray(input.outcomes) || input.outcomes.length!==3 || input.outcomes.some(o=>!o.label?.trim() || !o.criteria?.trim() || typeof o.probability!=='number' || !Number.isFinite(o.probability)))fail('Tiga hasil, kriteria dan peluang wajib diisi');
   if(!input.source || !safeUrl(input.source))fail('URL sumber penilaian wajib diisi');
   const topicId=`radar-${id}`;
   const existing=(await scenarios.list()).items.find(r=>r.topicId===topicId);
   if(existing)fail('Snapshot kandidat sudah ada');
   const steps=['pemain','insentif','jebakan_komitmen','analogi_sejarah','skenario','tanda'].map(kind=>({kind,text:input.steps?.[kind]}));
   const row=await scenarios.create({topicId,title:input.title,analyst:input.analyst,dueAt:input.dueAt,outcomeScope:input.outcomeScope,steps,outcomes:input.outcomes.map((o,i)=>({...o,id:'abc'[i]})),countries:[],flows:[],indicators:[]});
   candidate.status='Disetujui — snapshot terkunci'; candidate.snapshotId=row.id; candidate.approvedAt=row.createdAt; candidate.approvalSource=safeUrl(input.source);
   await write(s);return {candidate,snapshot:row};
   }; const next=approvalQueue.then(run,run); approvalQueue=next.catch(()=>{}); return next;
 }};
}
