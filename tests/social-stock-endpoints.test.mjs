import { test } from 'node:test';
import { strict as assert } from 'node:assert';

// Integration smoke tests: run the application server before invoking this file.
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:3210';
async function json(path) {
  const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(60_000) });
  const body = await response.json();
  assert.equal(response.status, 200, `${path}: ${body.error || response.statusText}`);
  return body;
}
test('social endpoint returns consistent post counts and echo', async () => {
  const social = await json('/api/social?q=IHSG');
  assert.ok(Array.isArray(social.echo));
  assert.ok(Array.isArray(social.byPlatform));
  assert.equal(social.byPlatform.reduce((sum, platform) => sum + platform.count, 0), social.sentiment.count);
});
test('stock prediction includes social analysis and echo', async () => {
  const stock = await json('/api/predict/stock?symbol=IHSG');
  assert.equal(stock.asset.code, 'IHSG');
  assert.ok(stock.prediction);
  assert.ok(Array.isArray(stock.social.echo));
  assert.equal(stock.social.byPlatform.reduce((sum, platform) => sum + platform.count, 0), stock.social.sentiment.count);
});
