import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCianjur } from '../lib/regional-food.js';

function html(items, date = '2026-12-03') {
  const props = { currentDate: [0, date], initialCommodities: [1, items.map(item => [0, item])] };
  return `<astro-island component-url="/PublicCommoditiesDirectory.js" props="${JSON.stringify(props).replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"></astro-island>`;
}
function item(name, price, fallback = false) {
  return { komoditas_id: [0, 1], nama_komoditas: [0, name], satuan: [0, 'Kg'], harga_today: [0, price], is_fallback: [0, fallback], total_pasar_lapor: [0, 5], h1: [0, { harga: [0, 10000] }] };
}
test('harga daerah bertanggal dan perubahan sesi sebelumnya', () => {
  const rows = parseCianjur(html([item('Tepung Tapioka (Aci)', 15000), item('Ubi Kayu/Singkong', 5000), item('Cabai Rawit Hijau', 45000)]));
  assert.equal(rows.length, 3); assert.equal(rows[0].changePct, 50); assert.equal(rows[0].date, '2026-12-03'); assert.equal(rows[0].markets, 5);
});
test('harga fallback tanpa tanggal laporan dan format rusak ditolak', () => {
  assert.deepEqual(parseCianjur(html([item('Cabai Rawit Hijau', 50000, true)])), []);
  assert.throws(() => parseCianjur(html([], '')));
  assert.throws(() => parseCianjur('<html/>'));
});
