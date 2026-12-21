import { useState } from 'react';
import { Card, Status, useData, muted, linkedValue } from './shared';
import { Hint } from '../components/Hint';
import { fmtDate } from '../lib/format';

type Summary = { id:string; title:string; date:string; startDate?:string; description:string };
type Evidence = { type:string; text:string; url:string };
type Branch = { id:string; title:string; claim:string; claimSource:string; status:string; comparison:string; evidence:Evidence[] };
type Event = Summary & { source:string; branches:Branch[]; timeline:{date:string; text:string; url:string}[]; voices:{id:string; text:string; disclaimer:string}[]; marketStudyUrl:string; marketCaveat:string; status?:string; marketContext?:string; marketContextUrl?:string; marketObservations?:{text:string; url:string}[]; forecastReport?:{at:string; prediction:string; result:string; brier:number}[] };
type Study = { series:{name:string; note?:string; measured:boolean; results:{horizon:number; change:number}[]}[] };
const labels:Record<string,string> = { terukur:'Bukti terukur', pernyataan_resmi:'Pernyataan resmi', media_analis:'Media / analis', riset_investigasi:'Riset independen', reaksi_warga:'Reaksi warga', dugaan_model:'Dugaan model' };
const aliases:Record<string,string> = { wapres:'pemilihan-wapres-2026', forum:'new-asia-forum-2026', makar:'dugaan-makar-eks-kapolri-2026' };
const evidenceColor:Record<string,string> = { terukur:'var(--accent)', pernyataan_resmi:'var(--up)', media_analis:'#d58a37', riset_investigasi:'#d58a37', reaksi_warga:'#a78bfa', dugaan_model:'var(--text-muted)' };
function ImpactMap({event}:{event:Event}) {
  const branches = event.branches;
  const heights = branches.map(b => Math.max(1, b.evidence.length) * 100 + 8);
  const height = Math.max(150, heights.reduce((a, b) => a + b, 16));
  const mid = height / 2;
  const lines = (text:string, limit:number) => { const out:string[] = []; for (const word of text.split(/\s+/)) { const last=out.length-1; if (last>=0 && `${out[last]} ${word}`.length<=limit) out[last]+=` ${word}`; else out.push(word); } return out; };
  const preview = (text:string) => { const wrapped=lines(text,37); return wrapped.length > 3 ? [...wrapped.slice(0,2), `${wrapped[2].slice(0,35).trimEnd()}…`] : wrapped; };
  return <section className="event-map"><h3 className="font-semibold">Peta rambatan dampak</h3><p className={muted}>Alur pernyataan dan bukti; bukan kesimpulan sebab-akibat. Geser ke samping untuk melihat peta.</p>
    <div className="event-map-legend">{['terukur','pernyataan_resmi','media_analis','reaksi_warga','dugaan_model'].map(type=><span key={type}><i style={{background:evidenceColor[type]}}/>{labels[type]}</span>)}</div>
    <div className="event-map-scroll" tabIndex={0} aria-label="Peta dampak, dapat digulir mendatar"><svg width="800" height={height} viewBox={`0 0 800 ${height}`} role="img" aria-label={`Peta cabang ${event.title}`}>
      <defs><marker id="event-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--text-muted)"/></marker></defs>
      <rect x="4" y={mid-31} width="190" height="62" rx="8" fill="var(--bg-raised)" stroke="var(--up)"/><text x="16" y={mid-6} fill="var(--text-muted)" fontSize="12">Peristiwa</text><text x="16" y={mid+8} fill="var(--text-primary)" fontSize="12" fontWeight="600"><title>{event.title}</title>{lines(event.title,24).slice(0,2).map((line,i)=><tspan x="16" dy={i ? 15 : 0} key={i}>{line}</tspan>)}</text>
      {branches.map((b,i)=>{const y=12+heights.slice(0,i).reduce((a,n)=>a+n,0); const center=y+heights[i]/2-8; const evidence=b.evidence.length ? b.evidence : [null]; return <g key={b.id}>
        <path d={`M194 ${mid} C225 ${mid} 225 ${center} 254 ${center}`} fill="none" stroke="var(--up)" markerEnd="url(#event-arrow)"/>
        <rect x="258" y={center-31} width="220" height="62" rx="8" fill="var(--bg-raised)" stroke="var(--up)"/><text x="270" y={center-8} fill="var(--text-muted)" fontSize="12">Klaim / cabang</text><text x="270" y={center+14} fill="var(--text-primary)" fontSize="13" fontWeight="600"><title>{b.title}</title>{lines(b.title,27).slice(0,1)}</text>
        {evidence.map((item,j)=>{const ey=y+j*100; const col=evidenceColor[item?.type || ''] || 'var(--text-muted)'; return <g key={j}><path d={`M478 ${center} C498 ${center} 498 ${ey+31} 514 ${ey+31}`} fill="none" stroke={col} strokeDasharray={item?.type === 'media_analis' || (!item && b.status === 'Tidak terjadi') ? '5 4' : undefined} markerEnd="url(#event-arrow)"/><rect x="518" y={ey} width="274" height="88" rx="8" fill="var(--bg-raised)" stroke={col}/><text x="530" y={ey+23} fill="var(--text-muted)" fontSize="12">{b.id === 'jabatan' && j === 0 ? b.status : !item && b.status === 'Tidak terjadi' ? 'Tidak terjadi' : labels[item?.type || ''] || 'Bukti belum tersedia'}</text><a href={item?.url} target="_blank" rel="noreferrer"><text x="530" y={ey+42} fill="var(--text-primary)" fontSize="12"><title>{item?.text || b.comparison}</title>{preview(item?.text || b.comparison).map((line,k)=><tspan x="530" dy={k ? 15 : 0} key={k}>{line}</tspan>)}</text></a></g>})}
      </g>})}
    </svg></div></section>;
}
export default function Events() {
  const list = useData<{items:Summary[]}>('/api/events');
  const [selected,setSelected] = useState(() => { const value=linkedValue(''); return aliases[value] || value; });
  const id = selected || list.data?.items[0]?.id;
  const detail = useData<{item:Event}>(id ? `/api/events?id=${encodeURIComponent(id)}` : '');
  const event = detail.data?.item;
  const study = useData<Study>(event?.marketStudyUrl || '');
  return <div className="grid gap-3"><Card title="Pilih peristiwa" info="Klaim, bukti dan reaksi pasar ditampilkan terpisah; hubungan bukan bukti sebab akibat.">
    {!list.data ? <Status error={list.error}/> : <select aria-label="Pilih peristiwa" className="max-w-full rounded border bg-[var(--bg-surface)] p-2" value={id || ''} onChange={e=>setSelected(e.target.value)}>{list.data.items.map(i=><option key={i.id} value={i.id}>{i.title}</option>)}</select>}
    {!event && id && <Status error={detail.error}/>}
    {event && <div className="mt-3 grid gap-4"><p className={muted}>{event.startDate ? `${fmtDate(event.startDate)} – ` : ''}{fmtDate(event.date)} · {event.description} <a className="underline" href={event.source} target="_blank" rel="noreferrer">Sumber</a></p>
    {event.status && <p className="font-semibold">{event.status}</p>}<ImpactMap event={event}/><h3 className="font-semibold">Klaim vs data</h3><div className="event-branches">{event.branches.map(branch=><section key={branch.id} className="event-branch"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{branch.title}</h3><span className="event-status">{branch.status}</span></div><div className="event-branch-row"><strong>Klaim</strong><span>{branch.claim} <a className="underline" href={branch.claimSource} target="_blank" rel="noreferrer">Sumber</a></span></div><div className="event-branch-row"><strong>Celah</strong><span>{branch.comparison}</span></div>{branch.evidence.map((e,i)=><div className="event-branch-row" key={i}><strong>{labels[e.type] || e.type}</strong><span>{e.text} <a className="underline" href={e.url} target="_blank" rel="noreferrer">Sumber</a></span></div>)}</section>)}</div>
    <h3 className="font-semibold">Garis waktu</h3><ol className="event-timeline">{event.timeline.map((t,i)=><li key={i}><strong>{fmtDate(t.date)}</strong> · {t.text} <a className="underline" href={t.url} target="_blank" rel="noreferrer">Sumber</a></li>)}</ol>
    <h3 className="font-semibold">Suara warga</h3>{event.voices.length ? event.voices.map(v=><p className="text-sm" key={v.id}>{v.text} · {v.disclaimer}</p>) : <p className={muted}>Belum ada bukti warga yang dikaitkan.</p>}
    {event.marketContext && <p className={muted}>{event.marketContext} <a className="underline" href={event.marketContextUrl} target="_blank" rel="noreferrer">Liputan CNBC ↗</a> Seri harian dimulai pada hari perdagangan berikutnya dan tidak mengukur reaksi intraday pukul 15.00.</p>}
    {event.marketObservations && <ul className="mt-2 space-y-1">{event.marketObservations.map(item => <li key={item.url} className={muted}>{item.text} <a className="underline" href={item.url} target="_blank" rel="noreferrer">Sumber ↗</a></li>)}</ul>}
    {event.forecastReport && <section><h3 className="font-semibold">Rapor prediksi</h3><p className={muted}>Penilaian sebelum hasil, belum terkalibrasi; skor Brier biner per versi, semakin kecil semakin baik.</p><ul>{event.forecastReport.map(row=><li key={row.at} className="text-sm">{row.at} · {row.prediction} · {row.result} · Brier {row.brier.toLocaleString('id-ID',{maximumFractionDigits:4})}</li>)}</ul></section>}
    <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">Reaksi pasar</h3>{study.data ? study.data.series.map(s=><Hint key={s.name} content={`${s.note || ''} ${event.marketCaveat} Perubahan dibanding distribusi historis, koreksi Bonferroni; hasil tidak membuktikan sebab-akibat.`}><button className="event-market-chip">{s.name} · {s.results.length ? s.results.map(r=>`H+${r.horizon} ${r.change.toLocaleString('id-ID',{maximumFractionDigits:2})}%`).join(', ') : s.measured ? 'Tidak signifikan' : 'Belum tersedia'}</button></Hint>) : <Status error={study.error}/>}</div>
    </div>}
  </Card></div>;
}
