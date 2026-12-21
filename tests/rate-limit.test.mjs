import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFileStorage } from '../lib/storage/index.js';
import { createRateLimiter } from '../lib/rate-limit.js';

test('pembaruan bersamaan dibatasi dan IP tidak disimpan', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'dukun-limit-'));
  try {
    const storage = createFileStorage({ directory });
    const check = createRateLimiter({ storage, key: randomBytes(32), limit: 5, clock: () => 120_000 });
    const results = await Promise.all(Array.from({ length: 20 }, () => check('192.0.2.100')));
    assert.equal(results.filter(result => result.allowed).length, 5);
    assert.equal(results.filter(result => !result.allowed).length, 15);
    assert.equal((await check('192.0.2.101')).allowed, true);
    assert.doesNotMatch(await readFile(path.join(directory, 'cache.json'), 'utf8'), /192\.0\.2\./);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('jendela baru mereset hitungan, sementara representasi IP setara berbagi batas', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'dukun-limit-'));
  try {
    let now = 60_000;
    const storage = createFileStorage({ directory });
    const check = createRateLimiter({ storage, key: randomBytes(32), limit: 1, clock: () => now });
    assert.equal((await check('192.0.2.1')).allowed, true);
    assert.deepEqual(await check('::ffff:192.0.2.1'), { allowed: false, retryAfter: 60 });
    now = 120_000;
    assert.equal((await check('192.0.2.1')).allowed, true);
    now = 60_001;
    assert.equal((await check('192.0.2.1')).allowed, false);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('alamat salah dan gangguan storage gagal tertutup', async () => {
  const storage = { async update() { throw new Error('offline'); } };
  const check = createRateLimiter({ storage, key: randomBytes(32) });
  assert.equal((await check('invalid')).allowed, false);
  assert.equal((await check('2001:db8::1')).allowed, false);
  assert.throws(() => createRateLimiter({ storage, key: randomBytes(4) }));
  assert.throws(() => createRateLimiter({ storage, key: randomBytes(32), limit: 0 }));
});
