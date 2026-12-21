import assert from "node:assert/strict";
import {
  chartInterval,
  chartRange,
  defaultChartRange,
} from "../web/src/lib/tradingview.ts";

assert.equal(chartInterval("saham", defaultChartRange("saham")), "D");
for (let range = 0; range < 4; range++)
  assert.equal(chartInterval("saham", range), "D");
assert.equal(chartInterval("forex", defaultChartRange("forex")), "60");
for (const range of [4, 5, 6]) {
  assert.equal(chartInterval("saham", range), "D");
  assert.equal(chartRange("saham", range), undefined);
}
assert.equal(chartRange("saham", 7), "12M");
assert.equal(chartRange("saham", 8), "60M");
assert.equal(chartRange("saham", 9), "ALL");
for (const kind of ["forex", "kripto"]) {
  assert.equal(chartInterval(kind, 4), "15");
  assert.equal(chartRange(kind, 4), "1D");
}
console.log("TradingView stock and forex intervals: OK");
