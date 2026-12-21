import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { countPrivateMatches, privateMarkers } from '../scripts/migration-privacy.js';

test('produksi memerlukan flag dan konfirmasi, uji tetap diizinkan', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dukun-guard-'));
  const script = path.resolve('scripts/migrate-to-mongo.js');
  const run = (args, extra = {}) => spawnSync(process.execPath, [script, ...args], { cwd: dir, env: { PATH:process.env.PATH, HOME:dir, MONGODB_URI:'', ...extra }, encoding:'utf8', timeout:5000 });
  try {
    for (const [args, extra] of [[['--write'],{}],[['--write','--production'],{}],[['--write'],{MIGRATE_CONFIRM:'dukun_finance'}]]) {
      const result = run(args, extra); assert.notEqual(result.status, 0); assert.match(result.stderr, /memerlukan --production/);
    }
    for (const [args, extra] of [[['--write','--production'],{MIGRATE_CONFIRM:'dukun_finance'}],[['--write'],{MONGODB_DB:'dukun_finance_test'}]]) {
      const result = run(args, extra); assert.notEqual(result.status, 0); assert.match(result.stderr, /Migrasi gagal/);
    }
  } finally { await rm(dir,{recursive:true,force:true}); }
});

test('pemindaian mendeteksi penanda privat dan tidak melewati bidang sealed palsu', () => {
  const markers = privateMarkers([{text:'kalimat privat sintetis'}]);
  assert.equal(countPrivateMatches({nested:{text:'kalimat privat sintetis'}},markers),1);
  assert.equal(countPrivateMatches({sealed:{value:'@contoh'}},markers),1);
  assert.equal(countPrivateMatches({text:'ringkasan pangan nasional'},markers),0);
});
