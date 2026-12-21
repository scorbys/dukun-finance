import test from 'node:test';
import assert from 'node:assert/strict';
import { impactMap, matchFood } from '../lib/impact.js';

test('rantai tapioka tidak disalahartikan sebagai gandum', () => {
  const map = impactMap({ title: 'Harga tepung tapioka naik karena singkong' });
  assert.equal(map.chain, 'tapioka');
  assert.ok(map.nodes.some(node => node.label === 'Singkong'));
  assert.ok(map.edges.every(edge => edge.evidence === 'Dugaan model'));
});
test('topik tidak dikenal tidak menciptakan hubungan', () => {
  assert.deepEqual(impactMap({ title: 'Peristiwa tanpa topik yang dikenali' }), { nodes: [], edges: [], chain: null });
});
test('kedelai memberi rantai tanpa klaim hubungan terukur', () => {
  const map = impactMap({ title: 'Perajin tahu tempe membahas kedelai' });
  assert.equal(map.chain, 'kedelai');
  assert.equal(map.edges.length, map.nodes.length - 1);
  assert.ok(map.edges.every(edge => edge.from && edge.to && edge.note));
});
test('judul cabai dan telur cocok dengan katalog dan sinonim', () => {
  const catalog = [{ id: 1, name: 'Cabai Rawit Merah' }, { id: 2, name: 'Telur Ayam Ras' }, { id: 3, name: 'Minyak Goreng Kemasan' }];
  const map = impactMap({ title: 'Harga Pangan Hari Ini: Cabe Rawit & Telor Ayam Naik' }, catalog);
  assert.equal(map.chain, 'pangan');
  assert.deepEqual(map.matchedFood, [1, 2]);
  assert.deepEqual(matchFood('Harga Minyakita naik', catalog).map(item => item.id), [3]);
  assert.ok(map.nodes.length >= 4);
});
test('tepung tapioka tidak mengambil harga tepung terigu dari katalog', () => {
  const catalog = [{ id: 40, name: 'Tepung Terigu Curah' }, { id: 108, name: 'Tepung Terigu Kemasan' }];
  assert.deepEqual(matchFood('Harga tepung tapioka di Ciamis naik', catalog), []);
});
