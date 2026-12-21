import { sanitizeCryptoMarkets, buildCryptoBubbles } from './public-crypto-snapshot.js';

const MARKETS = 'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&price_change_percentage=1h,24h,7d,30d&sparkline=true';
const TICKERS = 'https://api.gateio.ws/api/v4/futures/usdt/tickers';
const MAX_BYTES = 2 * 1024 * 1024;
const finite = value => {
  if ((typeof value !== 'number' && typeof value !== 'string') || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

// Hanya nilai pasar numerik dan kode kontrak yang diterbitkan.
export function sanitizeFuturesTickers(input) {
  if (!Array.isArray(input?.tickers) || !Number.isFinite(input.generatedAt)) throw new TypeError('Snapshot futures tidak valid');
  const seen = new Set();
  const tickers = input.tickers.slice(0, 5000).flatMap(row => {
    const contract = typeof row?.contract === 'string' && /^[A-Z0-9]{1,18}_USDT$/.test(row.contract) ? row.contract : '';
    if (!contract || seen.has(contract)) return [];
    const last = finite(row.last);
    if (last === null || last <= 0) return [];
    seen.add(contract);
    return [{contract, last, changePercentage:finite(row.change_percentage ?? row.changePercentage), volume24hQuote:finite(row.volume_24h_quote ?? row.volume24hQuote), fundingRate:finite(row.funding_rate ?? row.fundingRate)}];
  });
  return { tickers: tickers.sort((a, b) => (b.volume24hQuote ?? -1) - (a.volume24hQuote ?? -1)).slice(0, 100), generatedAt: input.generatedAt };
}

function abortable(promise, signal) {
  if (signal.aborted) return Promise.reject(new Error('Pengambilan data dibatalkan'));
  return new Promise((resolve, reject) => {
    const abort = () => reject(new Error('Pengambilan data dibatalkan'));
    signal.addEventListener('abort', abort, {once:true});
    Promise.resolve(promise).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

async function readJSON(url, fetchImpl, signal) {
  const response = await abortable(fetchImpl(url, { signal, redirect:'error', headers:{Accept:'application/json'} }), signal);
  if (!response.ok || response.redirected || (response.url && response.url !== url)) throw new Error('Sumber tidak tersedia');
  const length = Number(response.headers?.get('content-length'));
  if (Number.isFinite(length) && length > MAX_BYTES) throw new RangeError('Respons terlalu besar');
  if (!response.body?.getReader) throw new Error('Stream respons tidak tersedia');
  const reader = response.body.getReader(), parts = [];
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', abort, {once:true});
  let size = 0;
  try {
    for (;;) {
      const {done,value} = await abortable(reader.read(), signal);
      if (signal.aborted) throw new Error('Pengambilan data dibatalkan');
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) throw new RangeError('Respons terlalu besar');
      parts.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const part of parts) { bytes.set(part, offset); offset += part.byteLength; }
    return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes));
  } finally {
    signal.removeEventListener('abort', abort);
    void reader.cancel().catch(() => {});
  }
}

// Tidak memakai cache, kredensial, atau penyimpanan. Pemanggil menerbitkan
// hasil setelah memeriksa pagar penjadwal dan masa berlaku lease.
export async function loadPublicCrypto({signal, fetchImpl = fetch, timeoutMs = 10000, now = Date.now} = {}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 15000) throw new TypeError('Timeout tidak valid');
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const [rawMarkets, rawTickers] = await Promise.all([readJSON(MARKETS, fetchImpl, combined), readJSON(TICKERS, fetchImpl, combined)]);
  if (combined.aborted || !Array.isArray(rawMarkets) || !rawMarkets.length || !Array.isArray(rawTickers) || !rawTickers.length) throw new Error('Data pasar tidak tersedia');
  const generatedAt = now();
  if (!Number.isFinite(generatedAt)) throw new TypeError('Waktu tidak valid');
  const markets = sanitizeCryptoMarkets(rawMarkets);
  const futures = sanitizeFuturesTickers({tickers:rawTickers, generatedAt});
  if (!markets.length || !futures.tickers.length) throw new Error('Data pasar tidak tersedia');
  return {markets, bubbles:buildCryptoBubbles(markets, rawTickers, generatedAt), futures};
}
