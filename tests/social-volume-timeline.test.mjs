import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { volumeTimeline } from '../web/src/lib/volume-timeline.ts';

test('volume timeline preserves gaps without inventing observations', () => {
  const day = 86400;
  const start = Date.UTC(2026, 10, 6) / 1000;
  const end = Date.UTC(2026, 11, 4) / 1000;
  const timeline = volumeTimeline([start, start + 7 * day, end], day);
  assert.equal(timeline.length, 29);
  assert.equal(timeline[8], start + 8 * day);
  assert.equal(timeline.at(-1), end);
  assert.deepEqual(volumeTimeline([], day), []);
});
