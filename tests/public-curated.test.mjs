import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadPublicCurated } from '../lib/public-curated.js';

test('hanya dua file kurasi tetap yang dibaca dan data lain tidak terbawa', async () => {
  const requested = [];
  const citizenEvidence = { quote:'kutipan warga sintetis', actor:'@warga_sintetis' };
  const result = await loadPublicCurated({reader: async file => {
    requested.push(file.pathname.split('/').at(-1));
    if (!['scenario-forecasts.json','projection-report.json'].includes(requested.at(-1))) return Buffer.from(JSON.stringify(citizenEvidence));
    return readFile(file);
  }});
  assert.deepEqual(requested, ['scenario-forecasts.json','projection-report.json']);
  assert.ok(result.scenarios.items.length > 0);
  assert.ok(result.projections.length > 0);
  assert.doesNotMatch(JSON.stringify(result), /kutipan warga sintetis|@warga_sintetis/);
  assert.ok(result.scenarios.items.every(row => !('newsObservations' in row) && !('manualObservations' in row)));
});

test('perubahan file termasuk injeksi arsip ditolak sampai ditinjau ulang', async () => {
  await assert.rejects(loadPublicCurated({reader: async file => {
    const bytes = await readFile(file);
    return Buffer.from(`${bytes.toString('utf8')} `);
  }}), /perlu audit ulang/);
});

test('laporan proyeksi hanya untuk aset yang ada di berkas kurasi', async () => {
  const { curatedProjectionKeys, curatedProjectionReport } = await import('../lib/public-curated.js');
  const curated = await loadPublicCurated();
  const keys = curatedProjectionKeys(curated);
  assert.ok(keys.length > 0);
  const result = curatedProjectionReport(curated, keys[0].kind, keys[0].key);
  assert.equal(result.horizons.length, 2);
  assert.equal(curatedProjectionReport(curated, 'stock', 'TIDAKADA'), null);
  assert.ok(result.horizons.every(x => Array.isArray(x.bases) && Array.isArray(x.recent)));
});

test('skema snapshot idempoten dan membuang bidang privat, perubahan nilai ditolak', async () => {
  const { sanitizePublicCurated } = await import('../lib/public-curated.js');
  const curated = await loadPublicCurated();
  const modified = structuredClone(curated);
  modified.citizen_evidence = [{quote:'kutipan warga sintetis'}];
  modified.scenarios.items[0].manualObservations = {x:{note:'kutipan warga sintetis'}};
  modified.scenarios.items[0].countries[0].private = '@warga_sintetis';
  const clean = sanitizePublicCurated(modified);
  assert.deepEqual(clean, curated);
  assert.deepEqual(sanitizePublicCurated(clean), clean);
  assert.doesNotMatch(JSON.stringify(clean), /kutipan warga sintetis|@warga_sintetis/);
  modified.scenarios.items[0].title = 'kutipan warga sintetis';
  assert.throws(() => sanitizePublicCurated(modified), /perlu audit ulang/);
});
