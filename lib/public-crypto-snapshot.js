// Proyeksi terbatas untuk snapshot yang dibuat penjadwal dari CoinGecko dan
// Gate.io. Fungsi ini tidak melakukan jaringan atau membaca penyimpanan.
const numeric = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
const text = (value, pattern, fallback = '') => typeof value === 'string' && pattern.test(value) ? value : fallback;
const ticker = value => text(value, /^[A-Za-z0-9]{1,18}$/).toUpperCase();
const name = (value, fallback) => text(value, /^[A-Za-z0-9 .+()_-]{1,80}$/, fallback);
const id = value => text(value, /^[a-z0-9][a-z0-9-]{0,79}$/);
const image = value => {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && ['assets.coingecko.com','coin-images.coingecko.com'].includes(url.hostname)) return url.href;
  } catch { /* Gambar bukan bagian wajib dari harga. */ }
  return null;
};
const marketNumbers = ['current_price','market_cap','market_cap_rank','total_volume','price_change_percentage_1h_in_currency','price_change_percentage_24h','price_change_percentage_24h_in_currency','price_change_percentage_7d_in_currency','price_change_percentage_30d_in_currency'];

export function sanitizeCryptoMarkets(input) {
  if (!Array.isArray(input)) throw new TypeError('Daftar pasar kripto tidak valid');
  return input.slice(0,100).flatMap(row => {
    const coinId = id(row?.id), symbol = ticker(row?.symbol);
    if (!coinId || !symbol) return [];
    const result = {id:coinId,symbol:symbol.toLowerCase(),name:name(row.name,symbol),image:image(row.image)};
    for (const key of marketNumbers) result[key] = numeric(row[key]);
    const prices = Array.isArray(row.sparkline_in_7d?.price) ? row.sparkline_in_7d.price.slice(-200).filter(x => numeric(x) !== null) : [];
    result.sparkline_in_7d = {price:prices.length <= 48 ? prices : Array.from({length:48}, (_,i) => prices[Math.round(i * (prices.length - 1) / 47)])};
    return [result];
  });
}

// Anggota kontrak Gate yang digunakan hanya kode kontrak, bukan teks sumber.
export function buildCryptoBubbles(markets, gateTickers, generatedAt = Date.now()) {
  const allowed = new Set((Array.isArray(gateTickers) ? gateTickers.slice(0,5000) : []).map(row => text(row?.contract,/^[A-Z0-9]{1,18}_USDT$/).replace(/_USDT$/, '')).filter(Boolean));
  return sanitizeCryptoBubbles({coins:sanitizeCryptoMarkets(markets).map(row => ({id:row.id,symbol:row.symbol.toUpperCase(),name:row.name,image:row.image,price:row.current_price,marketCap:row.market_cap,volume:row.total_volume,rank:row.market_cap_rank,change:{'1h':row.price_change_percentage_1h_in_currency,'24h':row.price_change_percentage_24h,'7d':row.price_change_percentage_7d_in_currency,'30d':row.price_change_percentage_30d_in_currency},hasPerp:allowed.has(row.symbol.toUpperCase())})),generatedAt});
}

export function sanitizeCryptoBubbles(input) {
  if (!Array.isArray(input?.coins)) throw new TypeError('Gelembung kripto tidak valid');
  const coins = input.coins.slice(0,100).flatMap(row => {
    const coinId = id(row?.id), symbol = ticker(row?.symbol);
    if (!coinId || !symbol) return [];
    return [{id:coinId,symbol,name:name(row.name,symbol),image:image(row.image),price:numeric(row.price),marketCap:numeric(row.marketCap),volume:numeric(row.volume),rank:numeric(row.rank),change:Object.fromEntries(['1h','24h','7d','30d'].map(key => [key,numeric(row.change?.[key])])),trendingRank:null,hasPerp:row.hasPerp === true}];
  });
  return {coins,trending:[],generatedAt:numeric(input.generatedAt)};
}

const choice = (value, values) => values.includes(value) ? value : null;
const setupTypes = ['Trend pullback','Breakout retest','Breakdown retest'];
const directions = ['LONG','SHORT'];
function setup(value) {
  if (!value || typeof value !== 'object') return null;
  const side = choice(value.side,directions), type = choice(value.type,setupTypes), grade = choice(value.grade,['A','B','C']);
  const confidence = numeric(value.confidence);
  if (!side || !type || !grade || confidence === null || confidence < 50 || confidence > 100 || !['entry','sl','tp1','tp2'].every(key => numeric(value[key]) !== null && value[key] > 0)) return null;
  const result = {side,type,grade,confidence};
  for (const key of ['entry','sl','tp1','tp2','tickSize','expectedR','validUntil','maxLeverage']) result[key] = numeric(value[key]);
  return result;
}
function scanRow(row) {
  const base = ticker(row?.base);
  if (!base) return null;
  const result = {base,contract:`${base}_USDT`,name:name(row.name,base),tickSize:numeric(row.tickSize),price:numeric(row.price),confidence:numeric(row.confidence),side:choice(row.side,directions),status:choice(row.status,['lolos','hampir','pantau']),level:numeric(row.level),setup:setup(row.setup)};
  return result;
}
export function sanitizeFuturesScan(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.setups) || !Array.isArray(input.top24)) throw new TypeError('Pemindaian futures tidak valid');
  const source = input.regime || {};
  if (!choice(source.bias,['BULLISH','BEARISH','CAMPURAN']) || typeof source.btc4hAboveEma50 !== 'boolean' || typeof source.btc1dAboveEma50 !== 'boolean') throw new TypeError('Regime futures tidak valid');
  return {
    regime:{bias:choice(source.bias,['BULLISH','BEARISH','CAMPURAN']),btcPrice:numeric(source.btcPrice),change24h:numeric(source.change24h),btc4hAboveEma50:source.btc4hAboveEma50 === true,btc1dAboveEma50:source.btc1dAboveEma50 === true},
    setups:input.setups.slice(0,200).map(scanRow).filter(row => row?.setup),
    top24:input.top24.slice(0,24).map(scanRow).filter(row => row && (row.status !== 'lolos' || row.setup)),
    scanned:numeric(input.scanned),poolSize:numeric(input.poolSize),poolWinRate:numeric(input.poolWinRate),minConfidence:numeric(input.minConfidence),errors:numeric(input.errors),generatedAt:numeric(input.generatedAt),
  };
}
