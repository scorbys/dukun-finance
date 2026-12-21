// Jalankan: ego-browser nodejs < tests/dapur-date-dom.mjs (server 3210 aktif).
const task = await taskSpace('Uji format tanggal Dapur');
const page = task.page('p1');
try {
  await page.goto('http://localhost:3210/?tab=dapur&sub=harga');
  await page.waitForFunction(() => document.body.innerText.includes('Cabai rawit hijau') && document.body.innerText.includes('Frankfurter'), undefined, { timeout: 30000 });
  const check = async () => {
    const iso = await page.evaluate(() => document.body.innerText.match(/\b\d{4}-\d{2}\b/g) || []);
    if (iso.length) throw new Error(`Tanggal ISO ditemukan di teks DOM: ${iso.join(', ')}`);
  };
  await check();
  await page.hover('css=tr span[class*="sky-500"] >> nth=0');
  await page.waitForFunction(() => document.body.innerText.includes('harga daerah, bukan nasional'), undefined, { timeout: 5000 });
  await check();
  await page.goto('http://localhost:3210/?tab=makro');
  await page.waitForFunction(() => document.body.innerText.includes('Cadangan devisa'), undefined, { timeout: 30000 });
  await check();
  console.log('PASS: tanggal ISO tidak muncul di teks Dapur atau tooltip Cianjur');
} finally {
  await task.finish({ keep: [] });
}
