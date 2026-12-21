import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseJisdor, parseJisdorRows, recordJisdorHistory, compareRates } from '../lib/jisdor.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('JISDOR membaca baris terbaru dari tabel BI dan menolak halaman tanpa data', () => {
  const html = '<div id="tableData"><table><tr><td>2 Desember 2026</td><td>Rp 18.403,00</td></tr><tr><td>3 Desember 2026</td><td>Rp 18.431,00</td></tr></table></div>';
  const result = parseJisdor(html);
  assert.equal(result.date, "2026-12-03");
  assert.equal(result.value, 18431);
  assert.throws(() => parseJisdor("<html></html>"));
});

test('riwayat menyimpan seluruh tanggal BI, menggabungkan pembaruan tanpa mengisi tanggal hilang', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jisdor-'));
  try {
    const file = path.join(dir, 'history.json');
    const html = '<div id="tableData"><table><tr><td>2 Desember 2026</td><td>Rp 18.403,00</td></tr><tr><td>4 Desember 2026</td><td>Rp 18.431,00</td></tr></table></div>';
    recordJisdorHistory(parseJisdorRows(html), file);
    const history = recordJisdorHistory([{date:'2026-12-04',value:18432},{date:'2026-12-07',value:18400}], file);
    assert.deepEqual(history, {'2026-12-04':18432,'2026-12-02':18403,'2026-12-07':18400});
    assert.equal(history['2026-12-03'], undefined);
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), history);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('peringatan hanya jika selisih melebihi satu persen', () => {
  assert.equal(compareRates({rate: 102, date: '2026-12-03'}, {value:100,date:'2026-12-03'}).warning, true);
  assert.equal(compareRates({rate: 100, date: '2026-12-03'}, {value:100,date:'2026-12-03'}).warning, false);
  assert.equal(compareRates(null, {value:100}), null);
});
