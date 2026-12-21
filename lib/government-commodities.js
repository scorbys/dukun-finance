import fs from 'node:fs';
import { cached } from './cache.js';
import { robotsAllows } from './article-extract.js';
import { googleNews } from './sources.js';
const FILE = new URL('../data/acuan-komoditas.json', import.meta.url);
const months = ['januari','februari','maret','april','mei','juni','juli','agustus','september','oktober','november','desember'];
const options = { redirect:'error', signal:AbortSignal.timeout(10000), headers:{'User-Agent':'DukunFinanceBot/1.0 (public economic research)'} };
export function parseCpo(text, url) {
 const clean = text.replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/\s+/g,' ');
 const m = clean.match(/(?:periode)\s*1\s*[–—-]\s*(\d{1,2})\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\s+(20\d\d)[\s\S]{0,120}?(?:sebesar|ditetapkan sebesar)\s+(?:USD|US\$)\s*([\d.,]+)/i);
 if (!m || !/harga referensi[\s\S]{0,150}(?:sawit|CPO)/i.test(clean)) return null;
 const month = months.indexOf(m[2].toLowerCase()) + 1, year=Number(m[3]), end=Number(m[1]);
 if (end !== new Date(Date.UTC(year,month,0)).getUTCDate()) return null;
 const price=Number(m[4].replace(/\./g,'').replace(',','.')); if (!(price>100 && price<10000)) return null;
 const ym=`${year}-${String(month).padStart(2,'0')}`;
 return {symbol:'CPO-REF',name:'Harga Referensi CPO',unit:'USD/ton',price,source:'Kemendag · Harga Referensi CPO',sourceUrl:url,sourceDate:`${ym}-01`,validUntil:`${ym}-${end}`,periodLabel:`Acuan pemerintah · ${m[2]} ${year}`,frequency:'monthly'};
}
async function updateCpo() {
 return cached('official-cpo-page-v1',86400000,async()=>{
  try {
   const base='https://www.kemendag.go.id';
   const robots=await fetch(`${base}/robots.txt`,options); if(!robots.ok || !(robots.headers.get('content-type')||'').includes('text/plain')) return null;
   const rules=await robots.text(), listing='/berita/siaran-pers'; if(!robotsAllows(rules,listing)) return null;
   const response=await fetch(base+listing,options); if(!response.ok) return null;
   const html=await response.text();
   const urls=[...html.matchAll(/href=["']([^"']*\/berita\/siaran-pers\/[^"']*cpo[^"']*)["']/gi)].map(x=>new URL(x[1],base));
   for(const url of urls.slice(0,3)) { if(url.origin!==base || !robotsAllows(rules,url.pathname)) continue; const page=await fetch(url,options); if(!page.ok) continue; const found=parseCpo(await page.text(),url.href); if(found)return found; }
   return null;
  } catch { return null; }
 });
}
export function governmentCommodities(now = new Date(), updates = []) {
 const today=now.toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'});
 const rows=JSON.parse(fs.readFileSync(FILE,'utf8'));
 for(const item of updates.filter(Boolean)) { const i=rows.findIndex(x=>x.symbol===item.symbol); if(i>=0 && item.sourceDate>rows[i].sourceDate) rows[i]=item; }
 return rows.filter(x=>x.sourceDate<=today && x.price>0).map(x=>({...x,stale:today>x.validUntil,periodLabel:x.periodLabel+(today>x.validUntil?' · menunggu periode baru':''),change1d:null,change1m:x.previous>0?(x.price/x.previous-1)*100:null,spark:[]}));
}
// Dokumen JDIH saat ini berupa pindai: jangan menebak angka dari judulnya.
export function parseEsdmListing(html) {
 return [...html.matchAll(/<div class="item"[\s\S]*?(?=<div class="item"|$)/gi)].flatMap(([block])=>{
  const title=block.match(/<a[^>]+href="\/dokumen\/view\?id=\d+"[^>]*>([\s\S]*?)<\/a>/i)?.[1]?.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
  const href=block.match(/href="(\/dokumen\/download\?id=[^"]+\.pdf)"/i)?.[1];
  if (!title || !href || !/harga mineral logam/i.test(title) || !/harga batubara/i.test(title)) return [];
  return [{title,url:new URL(href,'https://jdih.esdm.go.id').href}];
 }).slice(0,5);
}
export async function esdmCandidates() {
 return cached('esdm-kepmen-list-v1',86400000,async()=>{
  const base='https://jdih.esdm.go.id', listing='/dokumen/index?DokumenSearch%5Bjudul%5D=HARGA%20ACUAN';
  const robots=await fetch(`${base}/robots.txt`,options);
  if(!robots.ok || !robotsAllows(await robots.text(),'/dokumen/index')) throw new Error('robots JDIH belum dapat diverifikasi');
  const response=await fetch(base+listing,options); if(!response.ok) throw new Error(`JDIH HTTP ${response.status}`);
  return {items:parseEsdmListing(await response.text()),checkedAt:new Date().toISOString(),note:'Dokumen dipindai; nilai perlu diverifikasi sebelum dipakai.'};
 });
}
// Hanya terima judul yang menyatakan komoditas, periode, satuan, dan (untuk HBA) kalori.
export function parseEsdmNews(item) {
 const title=item.title || '';
 if(!/\b(?:cnbc|kontan|bisnis|antara)\b/i.test(item.source || '')) return null;
 const period=title.match(/periode\s+(pertama|kedua|i{1,2}|1|2)\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\s+(20\d{2})/i);
 const value=title.match(/(?:US\$|USD)\s*([\d.]+(?:,\d+)?)\s*(?:per\s+|\/)\s*(?:dmt|ton)/i);
 if(!period || !value) return null;
 const coal=/batu\s*bara|\bHBA\b/i.test(title), nickel=/nikel/i.test(title);
 if(coal===nickel || (coal && !/6[.,]?322\s*(?:kcal(?:\/kg)?\s*)?GAR/i.test(title))) return null;
 const price=Number(value[1].replace(/\./g,'').replace(',','.')); if(!Number.isFinite(price) || (coal ? price<10 || price>1000 : price<1000 || price>100000)) return null;
 const month=months.indexOf(period[2].toLowerCase())+1, year=Number(period[3]), first=/^(?:pertama|i|1)$/i.test(period[1]);
 const start=first?1:15, end=first?14:new Date(Date.UTC(year,month,0)).getUTCDate(), ym=`${year}-${String(month).padStart(2,'0')}`;
 return {symbol:coal?'BATUBARA-HBA':'NIKEL-HMA',name:coal?'HBA Batu bara 6.322 GAR':'HMA Nikel',unit:coal?'USD/ton':'USD/dmt',price,source:`${item.source || 'Media'} · dari berita, menunggu Kepmen`,sourceUrl:item.link,sourceDate:`${ym}-${String(start).padStart(2,'0')}`,validUntil:`${ym}-${end}`,periodLabel:`Dari berita, menunggu Kepmen · ${period[2]} ${year} periode ${first?'I':'II'}`,frequency:'reference'};
}
async function esdmNews() {
 return cached('esdm-rss-acuan-v1',86400000,async()=>{
  const items=await googleNews('"harga acuan" (nikel OR batubara OR "batu bara") periode',{when:'30d'});
  return items.map(parseEsdmNews).filter(Boolean);
 });
}
export async function refreshedGovernmentCommodities(){
 const [cpo,,news] = await Promise.all([updateCpo(),esdmCandidates().catch(()=>null),esdmNews().catch(()=>[])]);
 return governmentCommodities(new Date(),[cpo,...news]);
}
