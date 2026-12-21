import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseEsdmNews} from '../lib/government-commodities.js';
test('RSS harus jelas periode, kalori dan sumber',()=>{const item={title:'HBA 6.322 GAR periode II Desember 2026 US$136,01 per ton',source:'Bisnis.com',link:'https://example.org'};assert.equal(parseEsdmNews(item)?.price,136.01);assert.equal(parseEsdmNews(item)?.sourceDate,'2026-12-15');assert.equal(parseEsdmNews({...item,title:'HBA periode II Desember 2026 US$136,01 per ton'}),null);assert.equal(parseEsdmNews({...item,source:'Tidak dikenal'}),null)});
