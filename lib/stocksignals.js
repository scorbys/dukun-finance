// Sinyal saham harian: hanya posisi beli dan confidence dari trade historis.
import { cached } from './cache.js';
import { normalizeStockSymbol } from './sources.js';
import { stockHistory } from './idx.js';
import { indicators, setupAt, simulate, summarize, confidenceFor, buildPool, MIN_CONFIDENCE } from './futures.js';

export const STOCK_UNIVERSE = ('ACES ADRO AADI AKRA AMMN AMRT ANTM ARTO ASII BBCA BBNI BBRI BBTN BMRI BRIS BRPT BUKA CPIN EMTK ESSA EXCL GGRM GOTO HRUM ICBP INCO INDF INKP INTP ISAT ITMG JPFA JSMR KLBF MAPI MBMA MDKA MEDC MIKA MTEL PGAS PGEO PTBA SIDO SMGR SRTG TBIG TINS TLKM TOWR TPIA UNTR UNVR BREN CUAN PANI DSSA BUMI RAJA PTRO WIFI MYOR HMSP BSDE CTRA PWON SMRA TOBA NCKL ENRG ELSA BNGA NISP MEGA BDMN PNBN BJBR BJTM SSIA WIKA PTPP ADHI').split(' ');
export { MIN_CONFIDENCE };
export function roundTick(price) {
  const tick = price < 200 ? 1 : price < 500 ? 2 : price < 2000 ? 5 : price < 5000 ? 10 : 25;
  return Math.floor(price / tick) * tick;
}
export function positionLots(capital, riskPct, entry, sl) {
  if (!(capital > 0 && riskPct > 0 && entry > sl && sl > 0)) return 0;
  return Math.max(0, Math.floor(Math.min(capital / (entry * 100), capital * riskPct / 100 / ((entry - sl) * 100))));
}
const bars = (history) => history.points.map((p) => ({ t:p.t, o:p.open ?? p.close, h:p.high, l:p.low, c:p.close, v:p.volume }));
function context(k, ind, i, market) {
  const ix = market.findLastIndex((x) => x.t <= k[i].t);
  return { trend: k[i].c > ind.ema200[i] ? 'searah' : 'melawan', btc: ix < 0 ? 'campuran' : market[ix].bias };
}
function analyzeRaw(symbol, history, market) {
  const k = bars(history);
  if (k.length < 215) throw new Error('Histori kurang dari 215 candle harian');
  const ind = indicators(k), trades = [];
  for (let i = 210; i < k.length - 4; i++) {
    const setup = setupAt(k, ind, i);
    if (!setup || setup.side !== 'LONG') continue;
    const result = simulate(k, setup, i);
    if (result.outcome === 'unfilled' || result.open) continue;
    trades.push({ type:setup.type, side:'LONG', ...context(k,ind,i,market), outcome:result.outcome, r:result.r });
    i += 3;
  }
  const i = k.length - 1;
  const s = setupAt(k, ind, i);
  return { symbol, price:k[i].c, trades, candidate:s?.side === 'LONG' ? { ...s, ctx:context(k,ind,i,market), t:k[i].t } : null };
}
function finalize(raw,pool,regime) {
  const {candidate, trades, ...base} = raw;
  const result = {...base, regime, coinBacktest:summarize(trades), setup:null};
  if (!candidate) return result;
  if (!pool.all?.n) return {...result, rejected:{reason:'Belum ada sampel uji balik yang memadai', confidence:null}};
  const conf = confidenceFor(candidate,candidate.ctx,trades,pool);
  const pct = Math.round(conf.confidence*100);
  if (conf.confidence < MIN_CONFIDENCE) return {...result, rejected:{type:candidate.type, side:'LONG', confidence:pct, reason:'Confidence di bawah 50%; level tidak diberikan.'}};
  const entry=roundTick(candidate.entry), sl=roundTick(candidate.sl), tp1=roundTick(candidate.tp1), tp2=roundTick(candidate.tp2);
  if (!(sl > 0 && sl < entry && entry < tp1 && tp1 <= tp2)) return {...result,rejected:{confidence:pct,reason:'Level tidak valid setelah pembulatan fraksi.'}};
  return {...result,setup:{type:candidate.type,side:'LONG',confidence:pct,entry,sl,tp1,tp2,entryMode:candidate.entryMode,expectedR:conf.expectedR,basis:{...conf.basis,label:conf.basis.label.replace(" BTC"," IHSG")},stock:conf.coin,signalTime:candidate.t, reversal:{note:'Keluar atau tunggu; tidak membuka short.'},positionSizing:'lot = min(modal / (entry × 100), risiko modal / ((entry − SL) × 100)), dibulatkan ke bawah'}};
}
export async function scanStocks() {
  try { return await cached('stocks:scan:idx:v1',6*3600_000,async()=>{
    const index=bars(await stockHistory('^JKSE','2y'));
    if(index.length < 215) throw new Error('Histori IHSG kurang dari 215 candle');
    const ii=indicators(index);
    const market=index.map((b,i)=>({t:b.t,bias:b.c>ii.ema200[i]?'searah':'melawan'}));
    const regime={bias:market.at(-1).bias==='searah'?'BULLISH':'BEARISH', index:'IHSG',price:index.at(-1).c};
    const data=await Promise.all(STOCK_UNIVERSE.map(async symbol=>{try{return analyzeRaw(symbol,await stockHistory(`${symbol}.JK`,'2y'),market);}catch(e){return {symbol,error:e.message};}}));
    const ok=data.filter(x=>!x.error), pool=buildPool(ok), details=Object.fromEntries(ok.map(x=>[x.symbol,finalize(x,pool,regime)]));
    const all=Object.values(details);
    return {regime,scanned:STOCK_UNIVERSE.length,pool,setups:all.filter(x=>x.setup).sort((a,b)=>b.setup.confidence-a.setup.confidence),rejected:all.filter(x=>x.rejected).map(x=>({symbol:x.symbol,...x.rejected})),near:[],watch:all.filter(x=>!x.setup&&!x.rejected).map(x=>({symbol:x.symbol,price:x.price,reason:'Belum ada setup LONG'})),details,errors:data.filter(x=>x.error),generatedAt:Date.now()};
  }); } catch(e) { return {status:'data belum tersedia',regime:{bias:'TIDAK TERSEDIA',index:'IHSG'},scanned:0,pool:{},setups:[],rejected:[],near:[],watch:[],details:{},errors:[{symbol:'IHSG',error:e.message}],generatedAt:Date.now()}; }
}
export async function analyzeStock(symbol) {
  const s=normalizeStockSymbol(symbol).replace(/\.JK$/,'');
  if(!STOCK_UNIVERSE.includes(s)) throw Object.assign(new Error('Kode tidak termasuk universe saham'),{status:400});
  const scan=await scanStocks();
  return scan.details[s] || {symbol:s,status:'data belum tersedia',error:scan.errors.find(x=>x.symbol===s)?.error || 'Data saham belum tersedia; akan dicoba lagi.'};
}
