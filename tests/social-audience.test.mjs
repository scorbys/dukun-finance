import { strict as assert } from 'node:assert';
import { prepareAudience, foodRelevant, sampleBuzz } from '../lib/social-audience.js';
import { socialNetwork } from '../lib/sna.js';
const p = prepareAudience([
  { platform: 'Bluesky', author: 'kumparan-poster.bsky.social', text: 'Berita A' },
  { platform: 'Bluesky', author: 'kumparan-poster.bsky.social', text: ' berita   A ' },
  { platform: 'Bluesky', author: 'warga.bsky.social', text: 'Berita A' },
  { platform: 'Bluesky', author: 'jpnn.com.web.brid.gy', text: 'Berita B' },
]);
assert.equal(p.duplicates, 1);
assert.equal(p.posts.filter(x => x.accountType === 'media').length, 2);
assert.equal(p.posts.filter(x => x.accountType === 'warga').length, 1);
assert.equal(socialNetwork(p.posts).nodes.find(n => n.author.startsWith('kumparan')).accountType, 'media');
assert.deepEqual(socialNetwork([{ platform:'Bluesky', author:'media', relations:[{ author:'warga', type:'repost' }] }]).edges.map(x => [x.source,x.target,x.type]), [['Bluesky:warga','Bluesky:media','repost']]);
assert.equal(foodRelevant([{text:'Kedelai dan estrogen memicu PCOS'},{text:'Harga kedelai naik, perajin tempe mogok'}], 'kedelai').posts.length, 1);
const exampleBuzz = () => ({ level: 81, label: 'Sangat riuh' });
assert.equal(sampleBuzz(Array.from({length:50}, (_, i) => ({ platform:'Bluesky', author:`u${i % 29}` })), exampleBuzz).level, null);
assert.equal(sampleBuzz(Array.from({length:49}, (_, i) => ({ platform:'Bluesky', author:`u${i}` })), exampleBuzz).level, null);
assert.equal(sampleBuzz(Array.from({length:50}, (_, i) => ({ platform:'Bluesky', author:`u${i}` })), exampleBuzz).level, null);
const now = Date.UTC(2026,11,4,12), posts = Array.from({length:60},(_,i)=>({platform:'Bluesky',author:`u${i}`,publishedAt:now-(i<30 ? 3600000 : (2+i%5)*86400000)}));
const relative = sampleBuzz(posts,exampleBuzz,now);
assert.equal(relative.ratio,6); assert.equal(relative.level,null); assert.equal(relative.label,'6,00× baseline sampel');
assert.equal(sampleBuzz(posts.filter(p=>p.publishedAt>now-86400000),exampleBuzz,now).ratio,null);
console.log('PASS audience classification, per-account deduplication, real graph direction');
