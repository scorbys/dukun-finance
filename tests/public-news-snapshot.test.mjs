import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchPublicNews, sanitizePublicNews, PUBLIC_NEWS_FEEDS} from '../lib/public-news-snapshot.js';

const rss = body => `<rss><channel>${body}</channel></rss>`;
const item = (title,link,date='Mon, 21 Dec 2026 10:15:00 GMT',extra='') => `<item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate>${extra}</item>`;
function feed(xml) { return new Response(xml,{status:200,headers:{'content-type':'application/rss+xml'}}); }

test('snapshot hanya berasal dari RSS tetap dan berisi empat field', async () => {
  const calls = [];
  const result = await fetchPublicNews({fetchImpl:async (url,options) => {
    calls.push({url,options});
    if (url !== 'https://www.antaranews.com/rss/ekonomi.xml') return new Response('',{status:503});
    return feed(rss(item('Pasar saham menguat','https://www.antaranews.com/berita/123/berita','Mon, 21 Dec 2026 10:15:00 GMT','<description>kutipan warga sintetis @warga_sintetis</description>')));
  }});
  assert.equal(calls.length,PUBLIC_NEWS_FEEDS.length);
  assert.ok(calls.every(call => call.options.redirect === 'error' && call.options.signal));
  assert.deepEqual(result.items,[{title:'Pasar saham menguat',link:'https://www.antaranews.com/berita/123/berita',publishedAt:Date.UTC(2026,11,21),source:'ANTARA'}]);
  assert.doesNotMatch(JSON.stringify(result),/kutipan warga sintetis|@warga_sintetis|description/);
  assert.deepEqual(sanitizePublicNews(result),result);
});

test('menolak URL di luar domain, parameter, kutipan, handle, dan data tambahan', () => {
  const row = {source:'ANTARA',title:'Berita pasar',link:'https://www.antaranews.com/berita/1/berita',publishedAt:Date.UTC(2026,11,21)};
  const input = {items:[
    {...row,private:'kutipan warga sintetis'},
    {...row,link:'https://tempo.co.example.org/read/1'},
    {...row,link:'http://bisnis.tempo.co/read/1'},
    {...row,link:'https://www.antaranews.com/berita/2?target=https://x.com/a/status/1'},
    {...row,link:'https://www.antaranews.com/berita/3',title:'kata @warga_sintetis'},
    {...row,link:'https://www.antaranews.com/berita/4',title:'&amp;quot;kata warga&amp;quot;'},
    {...row,source:'Penerbit lain'},
  ]};
  assert.deepEqual(sanitizePublicNews(input),{items:[row]});
});

test('menolak respons terlalu besar dan redirect serta tidak memakai arsip', async () => {
  await assert.rejects(fetchPublicNews({fetchImpl:async () => new Response('x'.repeat(300000))}),/tidak tersedia/);
  await assert.rejects(fetchPublicNews({fetchImpl:async () => ({ok:true,redirected:true,url:'https://example.test',body:null})}),/tidak tersedia/);
});

test('batas waktu membatalkan pengambilan sumber', async () => {
  await assert.rejects(fetchPublicNews({timeoutMs:15,fetchImpl:(_url,{signal}) => new Promise((resolve,reject) => signal.addEventListener('abort',() => reject(new Error('abort')),{once:true}))}),/tidak tersedia/);
  await assert.rejects(fetchPublicNews({timeoutMs:15,fetchImpl:async () => new Response(new ReadableStream({pull() { return new Promise(() => {}); }}))}),/tidak tersedia/);
});

test('feed yang berhasil tetap dipakai jika penerbit lain melewati batas waktu', async () => {
  const result = await fetchPublicNews({timeoutMs:15,fetchImpl:(url) => url.includes('antaranews.com')
    ? Promise.resolve(feed(rss(item('Pasar nasional','https://www.antaranews.com/berita/123'))))
    : new Promise(() => {})});
  assert.equal(result.items.length,1);
  assert.equal(result.items[0].source,'ANTARA');
});

test('penerbit baru tetap dibatasi domain artikel aslinya', () => {
  const at = Date.UTC(2026,11,21);
  const items = [
    {source:'ANTARA',title:'Kondisi ekonomi nasional',link:'https://www.antaranews.com/berita/123/ekonomi',publishedAt:at},
    {source:'Project Multatuli',title:'Ekonomi dan warga',link:'https://projectmultatuli.org/ekonomi/',publishedAt:at},
    {source:'detikcom',title:'Ekonomi Indonesia',link:'https://news.detik.com/berita/d-123/topik',publishedAt:at},
    {source:'Republika',title:'Ekonomi nasional',link:'https://ekonomi.republika.co.id/berita/123',publishedAt:at},
  ];
  assert.equal(sanitizePublicNews({items}).items.length,4);
  assert.equal(sanitizePublicNews({items:[{...items[0],link:'https://news.google.com/articles/123'}]}).items.length,0);
});

test('delapan sumber yang disetujui memakai tautan langsung dan nama penerbit', async () => {
  const result = await fetchPublicNews({fetchImpl:async url => {
    const source = PUBLIC_NEWS_FEEDS.find(entry => entry.feed === url);
    return feed(rss(item('Kabar ekonomi nasional',`https://${source.hosts[0]}/berita/123`)));
  }});
  assert.equal(result.items.length,8);
  assert.ok(!PUBLIC_NEWS_FEEDS.some(source => source.source === 'CNBC Indonesia'));
  assert.deepEqual(new Set(result.items.map(row => row.source)),new Set(PUBLIC_NEWS_FEEDS.map(source => source.source)));
  assert.ok(result.items.every(row => Object.keys(row).sort().join(',') === 'link,publishedAt,source,title'));
  assert.ok(result.items.some(row => row.source === 'detikcom' && row.link.startsWith('https://news.detik.com/')));
});

test('BBC membuang parameter pelacakan yang dikenal dan hasil tidak didominasi satu penerbit', () => {
  const at = Date.UTC(2026,11,21);
  const rows = Array.from({length:30},(_,i)=>({source:'ANTARA',title:'Berita ekonomi',link:`https://www.antaranews.com/berita/${i}`,publishedAt:at}));
  rows.push({source:'BBC Indonesia',title:'Kabar ekonomi',link:'https://www.bbc.com/indonesia/articles/123?at_medium=RSS&at_campaign=rss',publishedAt:at});
  rows.push({source:'BBC Indonesia',title:'Kabar lain',link:'https://www.bbc.com/indonesia/articles/456?next=https://x.com/a',publishedAt:at});
  const items = sanitizePublicNews({items:rows}).items;
  assert.equal(items.filter(item => item.source === 'ANTARA').length,11);
  assert.equal(items.find(item => item.source === 'BBC Indonesia').link,'https://www.bbc.com/indonesia/articles/123');
  assert.equal(items.length,12);
  assert.deepEqual(sanitizePublicNews({items}),{items});
});
