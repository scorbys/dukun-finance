import { test } from 'node:test';
import assert from 'node:assert/strict';
import { purgeMongoExpiredEvidence } from '../lib/storage/index.js';
import { purgeExpiredEvidence } from '../lib/citizen-evidence.js';

test('retensi hanya menghapus segel kedaluwarsa dan mengganti revisi', async () => {
  const now = Date.parse('2026-12-21T00:00:00Z');
  const rows = [
    { value: { sealed: { ct: 'x' }, sealedExpiresAt: new Date(now - 1), commodity: 'beras' }, _revision: 'old' },
    { value: { sealed: { ct: 'y' }, sealedExpiresAt: new Date(now + 1), commodity: 'gula' }, _revision: 'new' },
    { value: { sealedExpiresAt: new Date(now - 1), commodity: 'cabai' }, _revision: 'clean' },
  ];
  let command;
  const db = { async command(input) {
    command = input;
    const operation = input.updates[0];
    let nModified = 0;
    for (const row of rows) {
      if (row.value.sealed && row.value.sealedExpiresAt <= operation.q['value.sealedExpiresAt'].$lte) {
        delete row.value.sealed;
        row._revision = operation.u.$set._revision;
        nModified++;
      }
    }
    return { ok: 1, nModified };
  } };
  assert.equal(await purgeMongoExpiredEvidence(db, { now, maxTimeMS: 3000 }), 1);
  assert.equal(command.update, 'citizen_evidence');
  assert.equal(command.maxTimeMS, 3000);
  assert.equal(command.updates[0].multi, true);
  assert.deepEqual(command.updates[0].u.$unset, { 'value.sealed': '' });
  assert.notEqual(rows[0]._revision, 'old');
  assert.equal(rows[0].value.commodity, 'beras');
  assert.equal(rows[0].value.sealed, undefined);
  assert.ok(rows[1].value.sealed);
  assert.equal(rows[2]._revision, 'clean');
  assert.equal(await purgeMongoExpiredEvidence(db, { now }), 0);
});

test('retensi meneruskan pembatalan dan menolak kesalahan tulis', async () => {
  const controller = new AbortController();
  let passedSignal;
  const db = { async command(_command, options) { passedSignal = options.signal; return { ok: 1, writeErrors: [{ code: 1 }] }; } };
  await assert.rejects(purgeMongoExpiredEvidence(db, { signal: controller.signal }), /retensi gagal/);
  assert.equal(passedSignal, controller.signal);
  controller.abort();
  await assert.rejects(purgeMongoExpiredEvidence(db, { signal: controller.signal }), { name: 'AbortError' });
  await assert.rejects(purgeMongoExpiredEvidence(db, { maxTimeMS: 0 }), /Batas waktu/);
});

test('antarmuka arsip meneruskan batas waktu dan signal', async () => {
  const controller = new AbortController();
  let received;
  const store = { async purgeExpiredEvidence(options) { received = options; return 3; } };
  assert.equal(await purgeExpiredEvidence(42, { store, signal: controller.signal, maxTimeMS: 250 }), 3);
  assert.deepEqual(received, { now: 42, signal: controller.signal, maxTimeMS: 250 });
});
