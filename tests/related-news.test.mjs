import test from 'node:test';
import assert from 'node:assert/strict';
import { groupRelatedNews, isContraryNews } from '../web/src/lib/related-news.ts';

test('mengelompokkan laporan lintas media dan mempertahankan urutan terbaru', () => {
  const items = [
    { title: 'Harga Kedelai Terus Naik, Kopti Majalengka Pastikan Produksi Tahu-Tempe Tetap Berjalan', source: 'Zona Kabar', publishedAt: 10 },
    { title: 'Harga Kedelai Tembus Rp12 Ribu per Kg, Kopti Majalengka Pastikan Produksi Tahu-Tempe Tetap Berjalan', source: 'TINTAHIJAU', publishedAt: 20 },
    { title: 'Perajin Tahu Tempe Surati Zulhas Efek Harga Kedelai Makin Mahal', source: 'CNBC', publishedAt: 30 },
  ];
  const groups = groupRelatedNews(items);
  assert.equal(groups.length, 2);
  assert.equal(groups[0][0].source, 'CNBC');
  assert.equal(groups[1].length, 2);
  assert.equal(groups[1][0].source, 'TINTAHIJAU');
  assert.ok(isContraryNews(groups[1][0].title));
});

test('tidak menggabungkan kabar mogok dengan kabar bertentangan', () => {
  const groups = groupRelatedNews([{ title: 'KOPTI Ciamis Ikut Mogok Produksi Tahu Tempe', publishedAt: 1 }, { title: 'KOPTI Ciamis Tak Ikut Mogok Produksi Tahu Tempe', publishedAt: 2 }]);
  assert.equal(groups.length, 2);
});
