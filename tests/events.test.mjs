import test from 'node:test';
import assert from 'node:assert/strict';
import { getEvent, listEvents, evidenceTypes } from '../lib/events.js';

test('peristiwa bercabang, bersumber dan hanya menghubungkan arsip warga yang sesuai', () => {
  const archive = [{id:'1',impactIds:['new-asia-forum-2026'],account:'@synthetic_user',text:'pendapat warga',date:'2026-12-09',url:''},{id:'2',account:'@synthetic_user',text:'tidak terkait'}];
  const event = getEvent('new-asia-forum-2026', archive);
  assert.deepEqual(event.branches.map(x => x.id), ['ltj','natuna','bumn']);
  assert.deepEqual(event.voices.map(x => x.id), ['1']);
  assert.match(event.voices[0].disclaimer, /belum diverifikasi/);
  assert.equal(event.graph.edges.length, 3);
  assert.ok(evidenceTypes.includes('riset_investigasi'));
  assert.equal(evidenceTypes.length, 6);
  assert.ok(event.branches.every(x => x.claimSource.startsWith('https://') && x.evidence.every(y => evidenceTypes.includes(y.type) && y.url.startsWith('https://'))));
  assert.equal(listEvents()[0].id, event.id);
  assert.equal(getEvent('tidak-ada'), null);
  event.branches.pop();
  assert.equal(getEvent('new-asia-forum-2026').branches.length, 3);
});

test('hasil Wapres mencatat waktu penetapan, mufakat, pelantikan dan prediksi sebelum hasil', () => {
  const event = getEvent('pemilihan-wapres-2026');
  assert.equal(event.eventAt, '2026-12-11T15:00:00+07:00');
  assert.match(event.status, /Dilantik/);
  assert.match(event.description, /tanpa voting/);
  assert.match(event.description, /waktu sumpah persis belum dilaporkan/);
  assert.match(event.branches.find(x => x.id === 'jabatan').comparison, /Muhammad Saleh Mustafa dan Alim Setiawan Slamet/);
  assert.ok(event.marketObservations.some(x => x.text.includes('5.194')));
  assert.ok(event.marketObservations.every(x => x.url.startsWith('https://')));
  assert.match(event.branches.find(x => x.id === 'mekanisme').status, /Tidak terjadi/);
  assert.deepEqual(event.forecastReport.map(x => x.brier), [0.4225, 0.3025, 0.16]);
});
