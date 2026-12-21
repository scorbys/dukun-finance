import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

test('environment proses lebih utama, diikuti .env.local lalu .env', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dukun-env-'));
  try {
    await writeFile(path.join(dir, '.env.local'), 'DUKUN_TEST_LOCAL=local\nDUKUN_TEST_PROCESS=local\n');
    await writeFile(path.join(dir, '.env'), 'DUKUN_TEST_LOCAL=fallback\nDUKUN_TEST_FALLBACK=fallback\n');
    const module = pathToFileURL(path.resolve('lib/env.js')).href;
    const script = `await import(${JSON.stringify(module)}); if (process.env.DUKUN_TEST_PROCESS !== 'process' || process.env.DUKUN_TEST_LOCAL !== 'local' || process.env.DUKUN_TEST_FALLBACK !== 'fallback') process.exit(1)`;
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: dir, env: { PATH: process.env.PATH, DUKUN_TEST_PROCESS: 'process' } });
    assert.equal(result.status, 0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
