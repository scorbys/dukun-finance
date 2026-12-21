import assert from 'node:assert/strict';
const base = process.env.BASE_URL || 'http://localhost:3210';
const get = async (path) => { const response = await fetch(base + path); assert.ok(response.ok, `${path}: ${response.status}`); return response.json(); };
const [overview, markets, bubbles, stocks, snapshot, forex] = await Promise.all(['/api/overview','/api/crypto/markets','/api/crypto/bubbles','/api/stocks/list','/api/stocks/snapshot','/api/forex/rates'].map(get));
for (const [name, id] of [['Bitcoin','bitcoin'],['Ethereum','ethereum']]) {
  const tick = overview.tickers.find(x => x.key === name), coin = markets.find(x => x.id === id), bubble = bubbles.coins.find(x => x.id === id);
  assert.ok(tick && coin && bubble, `${name} missing`);
  assert.equal(tick.price, coin.current_price); assert.equal(tick.change1d, coin.price_change_percentage_24h);
  assert.equal(bubble.price, coin.current_price); assert.equal(bubble.change['24h'], coin.price_change_percentage_24h);
}
const bbca = stocks.items.find(x => x.Code === 'BBCA'), b = snapshot.items.find(x => x.symbol === 'BBCA');
assert.ok(bbca && b); assert.equal(bbca.Last,b.price); assert.ok(Math.abs(bbca.OneDay * 100 - b.change1d) < 1e-9);
const usd = overview.tickers.find(x => x.key === 'USD/IDR'), f = forex.rates.find(x => x.pair === 'USDIDR');
assert.ok(usd && f); assert.equal(usd.price,f.rate); assert.equal(usd.change1d,f.change1d);
console.log('BTC, ETH, BBCA, USDIDR: kutipan API konsisten');
