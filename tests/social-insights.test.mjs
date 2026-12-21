import assert from 'node:assert/strict';
import { socialNetwork } from '../lib/sna.js';
import { socialInsights } from '../lib/social-insights.js';
import { traceOrigins } from '../lib/origin.js';
const now = Date.now();
const posts = [
  {platform:'Bluesky',author:'alice',accountType:'warga',text:'Harga kedelai naik #pangan https://contoh.id/a saya khawatir',publishedAt:now,relations:[{author:'bob',type:'repost'}]},
  {platform:'Bluesky',author:'bob',accountType:'warga',text:'Harga kedelai naik #pangan https://contoh.id/a saya khawatir',publishedAt:now + 1000},
  {platform:'Bluesky',author:'media-poster',accountType:'media',text:'Harga kedelai naik #pangan',publishedAt:now},
];
const network = socialNetwork(posts);
const result = socialInsights(posts, network, traceOrigins(posts.filter(p => p.accountType === 'warga')));
assert.equal(result.clusters.length, 1);
assert.equal(result.clusters[0].accounts, 2);
assert.equal(result.hashtags[0].count, 3);
assert.equal(result.emotions.takut, 2);
assert.equal(result.links[0].value, 'contoh.id');
assert.equal(result.narratives[0].timeline[0].community, result.narratives[0].timeline[1].community);
assert.equal(result.influencers[0].degree, 1);
assert.ok(!result.narratives.some(n => n.timeline.some(p => p.author === 'media-poster')));
const { selectBlueskyCandidates } = await import('../lib/sources.js');
const candidates = Array.from({length: 25}, (_, i) => ({ uri: String(i), record: { text: 'Harga kedelai naik' }, likeCount: i, replyCount: 1 }));
candidates.push({ uri: 'irrelevant', record: { text: 'PCOS kedelai' }, likeCount: 999, replyCount: 1 });
const selected = selectBlueskyCandidates(candidates, 'kedelai');
assert.equal(selected.length, 20);
assert.equal(selected[0].uri, '24');
assert.ok(!selected.some(p => p.uri === 'irrelevant'));
