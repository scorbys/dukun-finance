import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFileStorage, createStorage, storageDriver } from '../lib/storage/index.js';

test('storage file: simpan, baca, filter, append dan hapus', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'dukun-storage-'));
  try {
    const storage = createFileStorage({ directory });
    await Promise.all([storage.put('arsip', 'a', { type: 'x' }), storage.put('arsip', 'b', { type: 'y' })]);
    assert.deepEqual(await storage.get('arsip', 'a'), { type: 'x' });
    assert.deepEqual(await storage.list('arsip', { type: 'x' }), [{ type: 'x' }]);
    const id = await storage.append('arsip', { type: 'z' });
    assert.deepEqual(await storage.get('arsip', id), { type: 'z' });
    assert.equal(await storage.remove('arsip', 'a'), true);
    assert.equal(await storage.get('arsip', 'a'), null);
    assert.equal(await storage.get('arsip', 'toString'), null);
    await storage.put('arsip', 'toString', { type: 'valid' });
    assert.deepEqual(await storage.get('arsip', 'toString'), { type: 'valid' });
    await Promise.all(Array.from({length: 20}, () => storage.update('arsip', 'counter', value => (value ?? 0) + 1)));
    assert.equal(await storage.get('arsip', 'counter'), 20);
    await assert.rejects(storage.put('../private', 'a', {}));
    await assert.rejects(storage.put('arsip', '__proto__', {}));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('pemilihan driver eksplisit dan Vercel menolak file', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'dukun-driver-'));
  try {
    const storage = await createStorage({ directory, uri: ['mongodb:', '//127.0.0.1:1'].join(''), driver: 'file', vercel: false });
    await storage.put('arsip', 'id', { local: true });
    assert.deepEqual(await storage.get('arsip', 'id'), { local: true });
    assert.equal(storageDriver({ driver: undefined, vercel: false }), 'file');
    assert.throws(() => storageDriver({ driver: 'file', vercel: true }), /mongo/);
    assert.throws(() => storageDriver({ driver: 'lain', vercel: false }), /STORAGE_DRIVER/);
    await assert.rejects(createStorage({ driver: 'mongo', uri: '', vercel: false }), /MONGODB_URI/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
