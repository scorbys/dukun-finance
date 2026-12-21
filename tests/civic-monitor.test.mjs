import { test } from 'node:test';
import assert from 'node:assert/strict';
import { datedRss } from '../lib/civic-monitor.js';
test('kandidat wajib memiliki tanggal dan tautan pada situs sumber',()=>{
 const xml='<item><title>Laporan</title><link>https://example.org/a</link><pubDate>Fri, 11 Dec 2026 00:00:00 GMT</pubDate></item><item><title>Tanpa tanggal</title><link>https://example.org/b</link></item><item><title>Luar</title><link>https://bad.example/c</link><pubDate>Fri, 11 Dec 2026 00:00:00 GMT</pubDate></item>';
 assert.deepEqual(datedRss(xml,'https://example.org').map(x=>x.title),['Laporan']);
});
test('kandidat terkait aparat diurutkan sebelum topik lain',async()=>{
 const {labelCandidates}=await import('../lib/civic-monitor.js');
 assert.deepEqual(labelCandidates([{title:'Banjir Aceh'},{title:'Polisi menahan mahasiswa'}]).map(x=>x.relevance),['aparat','lain']);
});
