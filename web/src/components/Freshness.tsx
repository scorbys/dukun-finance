import { useEffect, useState } from 'react';

type Item = {lastRun:string|null;lastSuccess:string|null;oldestSource:{name:string;savedAt:string;stale:boolean}|null;status:string;dataDate:string|null;lastError:{message:string}|null;nextRun:string|null;interval:number};
type Items = Record<string,Item>;
let current:Items = {};
let timer:ReturnType<typeof setInterval>|undefined;
const listeners = new Set<(items:Items)=>void>();
async function refresh() { try { const r=await fetch('/api/freshness'); if(!r.ok)return; current=(await r.json()).items||{}; listeners.forEach(fn=>fn(current)); } catch { /* Keep last known status. */ } }
function useFreshness() {
 const [items,setItems]=useState(current);
 useEffect(()=>{ listeners.add(setItems); if(!timer){void refresh();timer=setInterval(()=>void refresh(),60000)} return()=>{listeners.delete(setItems);if(!listeners.size&&timer){clearInterval(timer);timer=undefined}} },[]);
 return items;
}
const clock=(s:string)=>new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(s))+' WIB';
function sourceName(key:string) { if(key.startsWith('gn:'))return `Google News: ${key.slice(6)}`; if(key==='research:multatuli:rss')return 'RSS Project Multatuli'; if(key==='curated:news:v3')return 'Berita kurasi'; if(key==='cnbc:market')return 'CNBC Indonesia'; return key; }
const ageText=(age:number)=>age===0?'baru saja':`${age} mnt lalu`;
const dateOnly=(s:string)=>new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',year:'numeric'}).format(new Date(s));
function description(item:Item) {
 const age=item.lastSuccess ? Math.max(0,Math.floor((Date.now()-Date.parse(item.lastSuccess))/60000)) : null;
 const delayed=age!==null&&age*60000>item.interval*2 && !['di luar jam bursa','istirahat bursa','libur bursa'].includes(item.status);
 return `${item.status||'menunggu jadwal'}${item.lastRun?` · dijalankan ${clock(item.lastRun)}`:''}${age!==null?` · berhasil ${ageText(age)}`:''}${delayed?' · tertunda':''}${item.oldestSource?` · cache tertua ${sourceName(item.oldestSource.name)}: ${clock(item.oldestSource.savedAt)}${item.oldestSource.stale?' (sumber gagal)':''}`:''}${item.lastError?` · ${item.lastError.message}`:''}`;
}
export function FreshnessLabel({name}:{name:string}) {
 const item=useFreshness()[name];
 if(!item)return <span className="text-xs text-[var(--text-secondary)]">Status pembaruan belum tersedia</span>;
 const age=item.lastSuccess ? Math.max(0,Math.floor((Date.now()-Date.parse(item.lastSuccess))/60000)) : null;
 const closed=['di luar jam bursa','istirahat bursa','libur bursa'].includes(item.status);
 const lastCache=item.oldestSource ? ` · cache tertua ${clock(item.oldestSource.savedAt)}` : '';
 const next=item.nextRun ? ` · berikutnya ${clock(item.nextRun)}` : '';
 const data=closed && name==='saham' ? ` · ${item.status}${item.dataDate ? ` · tanggal data ${dateOnly(item.dataDate)}` : ' · tanggal data belum tersedia'}` : '';
 const label=age===null ? `${item.status}${lastCache}${next}` : `Pemeriksaan ${name}: ${ageText(age)}${age*60000>item.interval*2&&!closed?' · tertunda':''}${lastCache}${next}${data}`;
 return <details className="text-xs text-[var(--text-secondary)]"><summary className="cursor-pointer">{label}</summary>{description(item)}</details>;
}
export function Freshness() {
 const items=useFreshness();
 return <details className="mx-4 mt-2 text-xs text-[var(--text-secondary)]"><summary className="cursor-pointer">Pembaruan data otomatis</summary><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">{Object.entries(items).map(([name,item])=><span key={name}>{name}: {description(item)}</span>)}</div><p className="mt-1">Waktu cache bukan tanggal pengamatan sumber; data berkala dapat lebih lama.</p></details>;
}
