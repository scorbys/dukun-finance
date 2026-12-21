import test from "node:test";
import assert from "node:assert/strict";
import { foodImpact, foodPriceChange } from "../lib/pangan.js";

test("dampak pangan dihitung dari harga dan mengabaikan persentase sumber yang salah", () => {
  const result = foodImpact([
    { name: "Beras", today: 10500, yesterday: 10000, changePct: 233008.86 },
    { name: "Gula", today: 19000, yesterday: 20000, changePct: 233008.86 },
    { name: "Cabai", today: 10000, yesterday: 0.01, changePct: 233008.86 },
  ]);
  assert.ok(Math.abs(result.averageChangePct) < 1e-10);
  assert.equal(result.rising[0].name, "Beras");
  assert.equal(result.falling[0].name, "Gula");
  assert.equal(result.rising.length, 1);
});

test("harga nol, tidak valid, dan lonjakan ekstrem tidak masuk rata-rata", () => {
  for (const [today, yesterday] of [[0, 10000], [10000, 0], [10000, 0.01], [-1, 10000], [Infinity, 10000], [10000, 1]]) {
    assert.equal(foodPriceChange(today, yesterday), null);
  }
  assert.equal(foodImpact([{ name: "Beras", today: 10000, yesterday: 0, changePct: 233008.86 }]).averageChangePct, null);
  assert.equal(foodPriceChange("10000", "10000"), 0);
});
