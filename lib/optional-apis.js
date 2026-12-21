import { cached } from './cache.js';
const opts = () => ({signal:AbortSignal.timeout(12000),headers:{'User-Agent':'DukunFinance/1.0 (public economic research)'}});
async function json(url, options=opts()) { const r=await fetch(url,options); if(!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }
export function bpsDomains() {
 if(!process.env.BPS_API_KEY) return Promise.resolve({status:'butuh BPS_API_KEY',items:[]});
 return cached('bps-domains-v1',86400000,async()=>{
  const url=new URL('https://webapi.bps.go.id/v1/api/list/model/domain/lang/ind/key/'+encodeURIComponent(process.env.BPS_API_KEY)+'/');
  const data=await json(url); if(data.status!=='OK' && !Array.isArray(data.data)) throw new Error('BPS respons tidak tersedia');
  return {status:'tersedia',items:data.data?.[1] || []};
 });
}
export function youtubeSearch(query) {
 if(!process.env.YOUTUBE_API_KEY) return Promise.resolve(null);
 return cached(`youtube-search-v1:${query}`,3600000,async()=>{
  const url=new URL('https://www.googleapis.com/youtube/v3/search');
  url.search=new URLSearchParams({part:'snippet',type:'video',maxResults:'10',q:query,key:process.env.YOUTUBE_API_KEY});
  const data=await json(url); return (data.items||[]).map(x=>({title:x.snippet?.title,url:`https://www.youtube.com/watch?v=${encodeURIComponent(x.id?.videoId||'')}`,publishedAt:x.snippet?.publishedAt}));
 });
}
export function redditSearch(query) {
 const id=process.env.REDDIT_CLIENT_ID, secret=process.env.REDDIT_CLIENT_SECRET;
 if(!id || !secret) return Promise.resolve(null);
 return cached(`reddit-search-v1:${query}`,1800000,async()=>{
  const token=await json('https://www.reddit.com/api/v1/access_token',{...opts(),method:'POST',headers:{...opts().headers,Authorization:`Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials'});
  if(!token.access_token) throw new Error('Reddit token tidak tersedia');
  const url=new URL('https://oauth.reddit.com/search'); url.search=new URLSearchParams({q:query,sort:'new',limit:'25',restrict_sr:'false'});
  const data=await json(url,{...opts(),headers:{...opts().headers,Authorization:`Bearer ${token.access_token}`}});
  return (data.data?.children||[]).map(({data:p})=>({platform:'Reddit',text:[p.title,p.selftext].filter(Boolean).join(' ').slice(0,1000),author:p.author,url:`https://www.reddit.com${p.permalink}`,publishedAt:p.created_utc*1000,engagement:(p.score||0)+(p.num_comments||0)})).filter(p=>p.author&&Number.isFinite(p.publishedAt));
 });
}
