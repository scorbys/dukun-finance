import { cached } from './cache.js';
import { robotsAllows } from './article-extract.js';
import { parseRss } from './sources.js';
const SOURCES=[['Komnas HAM','https://www.komnasham.go.id/feed/'],['KontraS','https://kontras.org/feed/'],['YLBHI','https://ylbhi.or.id/feed/'],['Amnesty Indonesia','https://www.amnesty.id/feed/'],['Ombudsman','https://ombudsman.go.id/feed'],['Kompolnas','https://kompolnas.go.id/feed/']];
const options=()=>({redirect:'error',signal:AbortSignal.timeout(8000),headers:{'User-Agent':'DukunFinanceBot/1.0 (public-interest research)'}});
export function datedRss(xml, origin){
 return [...xml.matchAll(/<item\b[^>]*>[\s\S]*?<\/item>/gi)].flatMap(([block])=>{
  const date=block.match(/<pubDate\b[^>]*>([^<]+)<\/pubDate>/i)?.[1]; if(!date || !Number.isFinite(Date.parse(date)))return [];
  const [item]=parseRss(block); if(!item || !item.title || !Number.isFinite(item.publishedAt))return [];
  try { const url=new URL(item.link); if(url.origin!==origin || !/^https?:$/.test(url.protocol)) return []; return [{title:item.title,url:url.href,date:new Date(item.publishedAt).toISOString()}]; } catch{return [];}
 }).slice(0,20);
}
async function readSource([source,url]){
 return cached(`civic-monitor-v1:${source}`,3600000,async()=>{
  try {
   const target=new URL(url), robots=await fetch(`${target.origin}/robots.txt`,options());
   if(!robots.ok || !(robots.headers.get('content-type')||'').includes('text/plain')) return {source,url,status:'robots tidak dapat diverifikasi',items:[]};
   if(!robotsAllows(await robots.text(),target.pathname)) return {source,url,status:'tidak diizinkan robots',items:[]};
   const response=await fetch(url,options());
   if(!response.ok) return {source,url,status:`feed HTTP ${response.status}`,items:[]};
   const xml=await response.text(); if(!/<rss\b/i.test(xml))return {source,url,status:'feed RSS belum tersedia',items:[]};
   return {source,url,status:'diperiksa',items:datedRss(xml,target.origin),checkedAt:new Date().toISOString()};
  }catch {return {source,url,status:'feed belum dapat diakses',items:[]};}
 });
}
async function mediaFeed(source, domain) {
 return cached(`civic-media-v1:${source}`,3600000,async()=>{
  try {
   const url=new URL('https://news.google.com/rss/search');
   url.search=new URLSearchParams({q:`site:${domain} (polisi OR polda) (demo OR mahasiswa OR kekerasan OR tersangka) when:14d`,hl:'id',gl:'ID',ceid:'ID:id'}).toString();
   const res=await fetch(url,options()); if(!res.ok)return {source,status:`RSS HTTP ${res.status}`,items:[]};
   const xml=await res.text(); if(!/<rss\b/i.test(xml))return {source,status:'feed tidak tersedia',items:[]};
   const items=[...xml.matchAll(/<item\b[^>]*>[\s\S]*?<\/item>/gi)].flatMap(([block])=>{
    const date=block.match(/<pubDate\b[^>]*>([^<]+)<\/pubDate>/i)?.[1]; if(!date || !Number.isFinite(Date.parse(date)))return [];
    const [item]=parseRss(block); if(!item?.title) return [];
    try { const link=new URL(item.link); if(link.hostname!=='news.google.com')return []; return [{title:item.title,url:link.href,date:new Date(date).toISOString()}]; }catch{return [];}
   }).slice(0,100);
   return {source,status:'diperiksa',items,category:source==='kumparan'?'media pembanding framing':'media'};
  }catch {return {source,status:'feed belum dapat diakses',items:[]};}
 });
}
export function incidentCoverage(items, location) {
 const terms=location==='Yogyakarta'?/yogya|jogja|ugm|sleman/i:location==='Malang'?/malang/i:location==='Jakarta'?/jakarta|istana|dpr/i:/$^/;
 return items.filter(x=>terms.test(x.title)).length;
}
export function labelCandidates(items) { return items.map(item=>({...item,relevance:/polisi|polda|aparat|demo|penembakan|tembak|kriminalisasi|penahanan|mahasiswa|kekerasan|penyerangan/i.test(item.title)?'aparat':'lain'})).sort((a,b)=>Number(b.relevance==='aparat')-Number(a.relevance==='aparat')); }
export async function civicMonitor(){const [sources,media]=await Promise.all([Promise.all(SOURCES.map(readSource)),Promise.all([mediaFeed('Kompas','kompas.com'),mediaFeed('Tempo','tempo.co'),mediaFeed('kumparan','kumparan.com')])]);return {sources:sources.map(s=>({...s,name:s.source,items:labelCandidates(s.items)})),media:media.map(s=>({...s,name:s.source,items:labelCandidates(s.items)})),note:'Kandidat untuk ditinjau; tidak otomatis masuk linimasa.'};}
