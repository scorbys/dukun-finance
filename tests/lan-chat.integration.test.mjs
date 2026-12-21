import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Jalankan terhadap server uji yang diakses melalui alamat LAN, tanpa pekerjaan
// lain yang menulis rapor selama pengujian.
test('chat LAN menjawab prediksi tanpa mengubah rapor proyeksi', { skip: !process.env.LAN_TEST_URL, timeout: 120000 }, async () => {
  const base = process.env.LAN_TEST_URL;
  const access = await (await fetch(`${base}/api/access`)).json();
  assert.equal(access.writable, false, 'alamat pengujian harus dilihat server sebagai LAN');
  const before = await readFile('data/projection-report.json');
  const response = await fetch(`${base}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: 'prediksi saham BBCA besok' }) });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.ok(result.reply && !/gagal mengambil data/i.test(result.reply), result.reply);
  assert.deepEqual(await readFile('data/projection-report.json'), before);
  const denied = await fetch(`${base}/api/citizen-evidence`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Forwarded-For': '127.0.0.1' }, body: '{}' });
  assert.equal(denied.status, 403);
});
