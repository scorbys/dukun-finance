import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categorize, isHouseholdNews, HOUSEHOLD_QUERIES } from '../lib/news.js';
import { impactMap } from '../lib/impact.js';

test('topik rumah tangga masuk kategori dan peta sebagai dugaan', () => {
  for (const title of ['PPN naik', 'PPh 21 pekerja', 'Kelas menengah tertekan', 'PHK pekerja', 'Daya beli turun', 'UMP naik', 'UMR naik', 'BPJS naik', 'Tapera pekerja', 'cukai rokok', 'tarif listrik naik', 'BBM mahal', 'opsen pajak', 'efisiensi anggaran']) {
    assert.equal(isHouseholdNews({title}), true, title);
    assert.equal(categorize({title}), 'Ekonomi rumah tangga', title);
    assert.ok(impactMap({title}).nodes.length, title);
    assert.ok(impactMap({title}).edges.every(edge => edge.evidence === 'Dugaan model'), title);
  }
  assert.equal(isHouseholdNews({title:'Laporan panen kedelai'}), false);
  assert.equal(HOUSEHOLD_QUERIES.length, 3);
});
