import { jisdor, JISDOR_URL } from './jisdor.js';
import { stockHistory } from './idx.js';
import { commodities } from './pangan.js';
import { yahooHistory } from './sources.js';

export function ihsgYtd(history) {
  const points = (history.points || []).filter(p => Number.isFinite(p.t) && p.close > 0).sort((a,b)=>a.t-b.t);
  const localYear = t => new Date(t + 7*3600000).getUTCFullYear();
  const last = points.at(-1); if (!last) return null;
  const year = localYear(last.t);
  const base = points.filter(p=>localYear(p.t)===year-1).at(-1);
  if (!base || last.t - base.t > 370*86400000 || new Date(base.t+7*3600000).getUTCMonth() !== 11) return null;
  return { value:(last.close/base.close-1)*100, observedAt:new Date(last.t).toISOString(), source:history.source === 'Yahoo Finance' ? 'https://finance.yahoo.com/quote/%5EJKSE/' : 'https://pasardana.id/', sourceName:history.source, base:base.close, baseDate:new Date(base.t+7*3600000).toISOString().slice(0,10) };
}
export async function scenarioObservations() {
  const [bi, idx, goods, yahoo] = await Promise.allSettled([jisdor(), stockHistory('^JKSE','2y'), commodities(), yahooHistory('BZ=F','3mo')]);
  const observations = {};
  if (bi.status==='fulfilled' && bi.value.date) observations.jisdor = {value:bi.value.value, observedAt:`${bi.value.date}T00:00:00+07:00`,source:JISDOR_URL};
  if (idx.status==='fulfilled') { const ytd=ihsgYtd(idx.value); if(ytd) observations.ihsgYtd=ytd; }
  if (yahoo.status==='fulfilled') { const last=yahoo.value.points?.at(-1); if (last?.close>0 && last.t) observations.brent={value:last.close,observedAt:new Date(yahoo.value.lastUpdate || last.t).toISOString(),source:'https://finance.yahoo.com/quote/BZ%3DF/',frequency:'daily',sourceName:'Yahoo Finance'}; }
  if (!observations.brent && goods.status==='fulfilled') { const brent=goods.value.find(x=>x.symbol==='BZ=F'); if (brent?.price > 0 && brent.sourceDate && brent.source==='World Bank Pink Sheet') observations.brent={value:brent.price,observedAt:`${brent.sourceDate}T00:00:00Z`,source:'https://www.worldbank.org/en/research/commodity-markets',frequency:'monthly',basis:'Rata-rata bulanan, bukan harga harian',sourceName:brent.source}; }
  return observations;
}
