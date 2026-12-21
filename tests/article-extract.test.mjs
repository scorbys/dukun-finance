import { test } from 'node:test';
import assert from 'node:assert/strict';
import { robotsAllows } from '../lib/article-extract.js';

test('robots mematuhi aturan terpanjang, wildcard, dan akhir URL', () => {
  const rules = 'User-agent: *\nDisallow: /private\nAllow: /private/public\nDisallow: /*?secret=*\nDisallow: /ending$';
  assert.equal(robotsAllows(rules, '/private/a'), false);
  assert.equal(robotsAllows(rules, '/private/public/a'), true);
  assert.equal(robotsAllows(rules, '/news?secret=x'), false);
  assert.equal(robotsAllows(rules, '/ending'), false);
  assert.equal(robotsAllows(rules, '/ending-more'), true);
});
test('aturan khusus bot menggantikan wildcard', () => {
  assert.equal(robotsAllows('User-agent: *\nDisallow: /\nUser-agent: DukunFinanceBot\nAllow: /', '/news'), true);
});

test('RSS penerbit hanya cocok jika judul sama dan tanggal berdekatan', async () => {
  const { findRssMatch } = await import('../lib/article-extract.js');
  const article = { title: 'Harga kedelai naik di Jakarta', publishedAt: 1000000000 };
  const exact = { title: 'Harga Kedelai Naik di Jakarta!', publishedAt: 1000000000, link: 'https://www.antaranews.com/a' };
  assert.equal(findRssMatch(article, [exact]), exact);
  assert.equal(findRssMatch(article, [{ ...exact, title: 'Harga kedelai naik di Banten' }]), null);
  assert.equal(findRssMatch(article, [{ ...exact, publishedAt: 1000000000 + 49 * 3600000 }]), null);
});
