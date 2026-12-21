// Snapshot CoinGecko bersama: perubahan adalah periode bergulir 24 jam.
export function cryptoQuote(markets, id) {
  const coin = Array.isArray(markets) ? markets.find(item => item.id === id) : null;
  return { price: coin?.current_price ?? null, change1d: coin?.price_change_percentage_24h ?? null, source: 'CoinGecko', sourceDate: coin?.last_updated ?? null, period: '24 jam' };
}
