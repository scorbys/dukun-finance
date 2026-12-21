import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createNewsIndex, newsId } from '../lib/news-store.js';

test('indeks bertahan lintas proses, memperbaiki prefiks, dan mengabaikan artikel kedaluwarsa', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dukun-news-'));
  try {
    const file = path.join(dir, 'news-index.json');
    const article = { title: 'Kabar uji', source: 'Media', link: 'https://example.org/berita', summary: 'Ringkasan', publishedAt: Date.now() };
    const store = createNewsIndex(file);
    await store.update([article, { title: 'Lama', publishedAt: Date.now() - 31 * 86400000 }]);
    const id = newsId(article);
    assert.equal((await store.find(id + 'b')).title, article.title);
    assert.equal((await store.find(id + 'x')).id, id);
    assert.equal(await store.find(id + '/'), null);
    assert.deepEqual((await store.search('KABAR')).map(item => item.id), [id]);
    assert.deepEqual(await store.search('Lama'), []);
    assert.deepEqual(await store.search('  '), []);
    assert.equal(await store.find('0'.repeat(21)), null);
    assert.equal(Object.keys(JSON.parse(await readFile(file, 'utf8'))).length, 1);
    const moduleUrl = new URL('../lib/news-store.js', import.meta.url).href;
    const script = `import {createNewsIndex} from ${JSON.stringify(moduleUrl)}; console.log(JSON.stringify(await createNewsIndex(process.argv[1]).find(process.argv[2])))`;
    const result = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script, file, id], { encoding: 'utf8' }));
    assert.equal(result.title, article.title);
    assert.equal(result.summary, article.summary);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
