import { useEffect, useState } from 'react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Card, get, muted, num } from './shared';
import type { Social } from './Social';

const KEY='dukun-social-watch-v1';
function saved(): string[] { try { const x=JSON.parse(localStorage.getItem(KEY)||'[]'); return Array.isArray(x) ? x.filter((v): v is string=>typeof v==='string').slice(0,3) : []; } catch {return [];} }
export function SocialTools({ topic }: {topic:string}) {
  const [topics,setTopics]=useState<string[]>(saved);
  const [values,setValues]=useState<Record<string,Social>>({});
  const [errors,setErrors]=useState<Record<string,string>>({});
  const [draft,setDraft]=useState('');
  useEffect(()=>{localStorage.setItem(KEY,JSON.stringify(topics));},[topics]);
  useEffect(()=>{
    let active=true;
    async function refresh() { for (const q of topics) { if (!active) return; try {const result=await get<Social>(`/api/social?q=${encodeURIComponent(q)}`); if(active) {setValues(v=>({...v,[q]:result}));setErrors(e=>({...e,[q]:''}));}} catch {if(active)setErrors(e=>({...e,[q]:'Data belum tersedia'}));} } }
    void refresh(); const timer=window.setInterval(()=>{void refresh();},15*60_000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[topics]);
  function add(value:string){const q=value.trim().slice(0,80); if(q && topics.length<3 && !topics.some(t=>t.toLowerCase()===q.toLowerCase())) setTopics([...topics,q]);}
  return <Card title="Pantau dan bandingkan topik" info="Simpan hingga 3 topik di browser ini. Pengecekan tiap 15 menit hanya saat halaman terbuka; peringatan adalah lonjakan dalam sampel, bukan volume seluruh platform."><div className="mt-2 flex flex-wrap gap-2"><Input className="w-48 max-w-full" aria-label="Topik pantauan" value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Nama topik"/><Button onClick={()=>{add(draft);setDraft('');}} disabled={topics.length>=3}>Tambah</Button><Button variant="outline" onClick={()=>add(topic)} disabled={topics.length>=3}>Pantau topik ini</Button></div>{topics.length ? <div className="mt-3 grid gap-2 md:grid-cols-3">{topics.map(q=>{const d=values[q], counts=d?.trend?.series.reduce((a,s)=>[a[0]+(s.counts.at(-2)||0),a[1]+(s.counts.at(-1)||0)],[0,0]) || [0,0];const alert=counts[0]>=10 && counts[1]>=10 && counts[1]>=2*counts[0];return <div key={q} className="rounded border border-[var(--line-hair)] p-2 text-sm"><div className="flex justify-between gap-2"><strong>{q}</strong><button aria-label={`Hapus pantauan ${q}`} onClick={()=>setTopics(topics.filter(t=>t!==q))}>×</button></div>{d ? <><p>{d.sentiment.count} postingan warga · {d.audiences?.warga.accounts ?? 0} akun</p><p>Sentimen {num(d.sentiment.score)} · {d.buzz.level === null ? d.buzz.label : `${num(d.buzz.level)}/100`}</p><p>{counts[1]} vs {counts[0]} postingan/hari (UTC)</p>{alert && <strong role="status">Lonjakan sampel ≥2×</strong>}</> : <p>{errors[q]||'Memuat…'}</p>}</div>})}</div>:<p className={`mt-2 ${muted}`}>Belum ada topik pantauan.</p>}</Card>;
}
