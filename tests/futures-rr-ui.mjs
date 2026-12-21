import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// DGAI API response, captured at full precision. expectedR intentionally differs
// from the take-profit multiples: it is not the R:R displayed in the UI.
const setup = {
  entry: 0.6944349113702407,
  sl: 0.7158186575502303,
  tp1: 0.6623592921002563,
  tp2: 0.6302836728302719,
  side: 'SHORT', grade: 'A', type: 'Trend pullback', confidence: 70,
  expectedR: 0.53,
};
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/futures/scan**', route => route.fulfill({ json: {
    regime: { bias: 'Netral', change24h: 0, btc4hAboveEma50: true, btc1dAboveEma50: true },
    setups: [{ base: 'DGAI', setup }], top24: [], scanned: 1, poolSize: 1, minConfidence: 50,
  } }));
  await page.route('**/api/futures/analyze**', route => route.fulfill({ json: {
    setup, candles: [], price: setup.entry, trend4h: 'Turun', dailyBias: 'Turun', funding: 0,
  } }));
  await page.goto(`${process.env.BASE_URL || 'http://localhost:3210'}/?tab=futures&theme=dark`, { waitUntil: 'domcontentloaded' });
  await page.getByText('DGAI USDT').waitFor();
  const ratio = await page.locator('dt').filter({ hasText: 'R:R TP1 / TP2' }).locator('..').innerText();
  assert.match(ratio, /1,5×\s*\/\s*3×/);
  assert.deepEqual(errors, []);
  await page.screenshot({ path: '/tmp/dukun-futures-rr.png' });
  console.log(`PASS DGAI: ${ratio.replaceAll('\n', ' ')}`);
} finally {
  await browser.close();
}
