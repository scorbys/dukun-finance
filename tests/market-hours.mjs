import assert from 'node:assert/strict';
import { marketState, countdown } from '../web/src/marketHours.ts';
const date = s => new Date(s);
let state = marketState('idx',date('2026-11-20T04:45:00Z')); // Friday 11:45 WIB
assert.equal(state.label,'Istirahat');
assert.equal(countdown(state,date('2026-11-20T04:45:00Z')),'buka dalam 2j 15m');
state=marketState('idx',date('2026-11-20T02:00:00Z')); // Fri 09 WIB
assert.equal(countdown(state,date('2026-11-20T02:00:00Z')),'tutup dalam 2j 30m');
assert.equal(marketState('idx',date('2026-12-25T03:00:00Z')).phase,'closed');
assert.equal(marketState('idx',date('2026-11-23T01:46:00Z')).label,'Pra-pembukaan');
assert.equal(marketState('idx',date('2026-11-23T08:50:00Z')).label,'Pra-penutupan');
assert.equal(marketState('forex',date('2026-11-22T20:59:00Z')).phase,'closed');
assert.equal(marketState('forex',date('2026-11-22T21:00:00Z')).phase,'open');
assert.equal(marketState('forex',date('2026-11-27T20:59:00Z')).phase,'open');
assert.equal(marketState('forex',date('2026-11-27T21:00:00Z')).phase,'closed');
// Same UTC instant: NY opens at 13:30 UTC in summer, 14:30 UTC in winter.
assert.equal(marketState('nyse',date('2026-07-06T14:00:00Z')).phase,'open');
assert.equal(marketState('nyse',date('2026-11-23T14:00:00Z')).phase,'closed');
assert.equal(marketState('nyse',date('2026-11-23T14:30:00Z')).phase,'open');
assert.equal(marketState('tokyo',date('2026-11-20T03:00:00Z')).label,'Istirahat');
console.log('PASS market hours: BEI Friday/holiday, forex weekend, New York DST, Tokyo break');
