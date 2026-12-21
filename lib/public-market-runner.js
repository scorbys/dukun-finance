import { readFile } from 'node:fs/promises';
import { publicMarketData } from './privacy.js';

const STOCK_URL = 'https://pasardana.id/api/StockSearchResult/GetAll';
const RATE_URL = 'https://api.frankfurter.dev/v1/latest?from=USD&to=IDR';
const round = (value, digits = 2) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 10 ** digits) / 10 ** digits : null;
};

async function json(url, signal, fetchImpl) {
  if (!signal || signal.aborted) throw new Error('Pengambilan dibatalkan');
  const response = await fetchImpl(url, {signal,redirect:'error',headers:{Accept:'application/json'}});
  if (!response.ok || response.redirected || (response.url && response.url !== url)) throw new Error('Sumber tidak tersedia');
  const length = Number(response.headers?.get('content-length'));
  if (Number.isFinite(length) && length > 10_000_000) throw new Error('Respons terlalu besar');
  if (!response.body?.getReader) throw new Error('Stream tidak tersedia');
  const reader = response.body.getReader(), parts = []; let size = 0;
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort',abort,{once:true});
  try {
    while (true) {
      if (signal.aborted) throw new Error('Pengambilan dibatalkan');
      const {done,value} = await reader.read();
      if (signal.aborted) throw new Error('Pengambilan dibatalkan');
      if (done) break;
      size += value.byteLength;
      if (size > 10_000_000) throw new Error('Respons terlalu besar');
      parts.push(value);
    }
    return JSON.parse(Buffer.concat(parts.map(part => Buffer.from(part))).toString('utf8'));
  } finally { signal.removeEventListener('abort',abort); void reader.cancel().catch(() => {}); }
}

// Satu batch tanpa cache samping atau penulisan histori. Penerbitan dilakukan dispatcher.
export async function loadPublicStocks({signal,fetchImpl=fetch}) {
  const rows = await json(STOCK_URL,signal,fetchImpl);
  if (!Array.isArray(rows) || rows.length > 2000) throw new Error('Snapshot saham tidak valid');
  const items = rows.map(row => ({symbol:row.Code,sector:row.NewSectorName,date:String(row.LastDate || '').slice(0,10),price:round(row.Last),change1d:row.OneDay == null ? null : round(Number(row.OneDay)*100),volume:round(row.Volume,0),value:round(row.Value,0)}));
  const result = publicMarketData('/api/stocks/snapshot',{items});
  if (!result.items.length || Buffer.byteLength(JSON.stringify(result)) >= 200_000) throw new Error('Snapshot saham kosong atau terlalu besar');
  return result;
}

// Indikator manual memiliki tanggal masing-masing; hanya kurs referensi diambil ulang.
export async function loadPublicMacro({signal,fetchImpl=fetch}) {
  const [raw,rate] = await Promise.all([readFile(new URL('../data/makro.json',import.meta.url),{encoding:'utf8',signal}),json(RATE_URL,signal,fetchImpl)]);
  const items = JSON.parse(raw), value = round(rate?.rates?.IDR);
  if (!Array.isArray(items) || !value || !/^\d{4}-\d{2}-\d{2}$/.test(rate.date)) throw new Error('Snapshot makro tidak valid');
  items.push({id:'usdidr',value,date:rate.date,source:'ECB',url:'https://www.frankfurter.app/'});
  const bi=items.find(x=>x.id==='bi'), fed=items.find(x=>x.id==='fed');
  if (Number.isFinite(bi?.value) && Number.isFinite(fed?.value)) items.push({id:'policySpread',value:round(bi.value-fed.value),date:bi.date,source:'Bank Indonesia'});
  return publicMarketData('/api/macro',{items});
}
