import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSaveHash, makeBookmarklet } from '../web/src/lib/bookmarklet.js';
import { mutateEvidence } from '../lib/citizen-evidence.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
test('hash menguraikan URL, akun, pilihan dan membatasi teks', () => {
 const p = new URLSearchParams({url:'https://www.threads.com/@warga/post/123',text:'kedelai '.repeat(300)});
 const result=parseSaveHash('#simpan?'+p); assert.equal(result.platform,'Threads'); assert.equal(result.account,'@warga'); assert.equal(result.text.length,1500);
 assert.equal(parseSaveHash('#simpan?url=javascript%3Aalert(1)').url,'');
 assert.equal(parseSaveHash('#simpan?url=https%3A%2F%2Fevilthreads.com%2F').platform,'Lainnya');
 assert.equal(parseSaveHash('#simpan?url=https%3A%2F%2Fprojectmultatuli.org%2Fartikel').platform,'Berita/Media');
 assert.equal(parseSaveHash('#simpan?url=https%3A%2F%2Fdetik.com.evil.test%2F').platform,'Lainnya');
 assert.equal(parseSaveHash('#lain'),null);
 assert.match(makeBookmarklet('http://localhost:3210'),/^javascript:/); assert.throws(()=>makeBookmarklet('javascript:alert(1)'));
});
test('arsip menolak duplikat, status dan panjang tak sah', () => {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dukun-bookmark-')), file=path.join(dir,'data.json');
 try { const row={action:'save',date:'2026-12-11',platform:'Threads',account:'@u',commodity:'tahu',text:'tahu mahal',url:'https://threads.com/@u/post/1',verification:'Terverifikasi'};
  assert.equal(mutateEvidence(row,file)[0].verification,'Terverifikasi'); assert.throws(()=>mutateEvidence(row,file),/sudah ada/);
  assert.throws(()=>mutateEvidence({...row,url:'',verification:'???'},file),/Status/); assert.throws(()=>mutateEvidence({...row,url:'',text:'x'.repeat(20001)},file),/Panjang/);
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
