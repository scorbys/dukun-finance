import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('migrasi mengabaikan cache sosial, radar dan berita historis', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dukun-migration-'));
  try {
    await mkdir(path.join(dir, '.cache', 'social-daily'), { recursive: true });
    await mkdir(path.join(dir, '.cache', 'news-items'), { recursive: true });
    await mkdir(path.join(dir, 'data'), { recursive: true });
    await writeFile(path.join(dir, '.cache', 'issue-radar.json'), 'bukan json');
    await writeFile(path.join(dir, '.cache', 'social-daily', `${'a'.repeat(64)}.json`), 'bukan json');
    await writeFile(path.join(dir, '.cache', 'news-items', `${'b'.repeat(20)}.json`), 'bukan json');
    await writeFile(path.join(dir, 'data', 'news-index.json'), 'bukan json');
    const result = spawnSync(process.execPath, [path.resolve('scripts/migrate-to-mongo.js'), '--dry-run'], {
      cwd: dir, env: { PATH: process.env.PATH, HOME: dir, STORAGE_DRIVER: 'file' }, encoding: 'utf8', timeout: 15000,
    });
    assert.equal(result.status, 0);
    assert.match(result.stdout, /0 berkas terbaca, 0 dokumen siap di-upsert, 0 sumber atau ID tidak valid/);
    assert.match(result.stdout, /Cache radar, sosial dan berita historis dikecualikan/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
