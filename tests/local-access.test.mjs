import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

test('akses tulis localhost tetap tersedia saat token dikonfigurasi', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dukun-access-'));
  try {
    const sample = randomBytes(24).toString('hex');
    const server = pathToFileURL(path.resolve('server.js')).href;
    const script = `
      import { Readable } from 'node:stream';
      const { handleRequest } = await import(${JSON.stringify(server)});
      async function request(address, method, url, token) {
        const req = Readable.from([]);
        Object.assign(req, { url, method, headers: { host: 'localhost', ...(token ? { 'x-admin-token': token } : {}) }, socket: { remoteAddress: address } });
        let status, body;
        const res = { writeHead(code) { status = code; return this; }, end(value) { body = value; return this; } };
        await handleRequest(req, res);
        return { status, body };
      }
      for (const address of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
        const access = await request(address, 'GET', '/api/access');
        if (!JSON.parse(access.body).writable || (await request(address, 'POST', '/api/nonexistent')).status !== 404) process.exit(1);
      }
      const remote = '192.0.2.1';
      if (JSON.parse((await request(remote, 'GET', '/api/access')).body).writable) process.exit(2);
      if ((await request(remote, 'POST', '/api/nonexistent')).status !== 403) process.exit(3);
      if (!JSON.parse((await request(remote, 'GET', '/api/access', process.env.ADMIN_TOKEN)).body).writable) process.exit(4);
      process.env.VERCEL = '1';
      if (JSON.parse((await request('127.0.0.1', 'GET', '/api/access')).body).writable) process.exit(5);
    `;
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: dir, env: { PATH: process.env.PATH, HOME: dir, ADMIN_TOKEN: sample, STORAGE_DRIVER: 'file', THREADS_ENABLED: '0' }, timeout: 15000,
    });
    assert.equal(result.status, 0, `Pemeriksaan akses gagal (status ${result.status})`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
