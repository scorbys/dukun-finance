import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { normalizeNewsItem, parseRss, BLOCKED_NEWS_DOMAINS } from '../lib/sources.js';

test('normalisasi judul domain dan nama Kompas tanpa menghapus judul asli', () => {
  assert.equal(normalizeNewsItem({title:'Harga pangan naik - kumparan.com', source:'kumparan'}).title, 'Harga pangan naik');
  assert.equal(normalizeNewsItem({title:'Harga - kebijakan baru', source:'Kompas.com'}).title, 'Harga - kebijakan baru');
  assert.equal(normalizeNewsItem({title:'Harga - kompas.com', source:'Kompas.com'}).source, 'Kompas');
  const xml = '<rss><item><title>Ekonomi - kumparan.com</title><source>kumparan</source><link>https://example.com</link><pubDate>Fri, 11 Dec 2026 00:00:00 GMT</pubDate></item></rss>';
  assert.equal(parseRss(xml)[0].title, 'Ekonomi');
  assert.equal(BLOCKED_NEWS_DOMAINS.includes('kumparan.com'), false);
});
