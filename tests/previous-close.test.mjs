import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { previousDailyClose } from '../web/src/lib/previous-close.ts';

test('previous close uses last bar of previous Jakarta day rather than previous intraday bar', () => {
  const at = (iso, close) => ({t: Date.parse(iso), close});
  const history = [at('2026-12-03T08:00:00Z', 102), at('2026-12-04T02:00:00Z', 104), at('2026-12-04T03:00:00Z', 105), at('2026-12-03T06:00:00Z', 101)];
  assert.equal(previousDailyClose(history), 102);
  assert.equal(previousDailyClose(history.slice(1, 3)), null);
});
