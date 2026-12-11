import test from "node:test";
import assert from "node:assert/strict";
import { toImperial, toMetric } from "./utils/units";

test("formats imperial distances and carries rounded inches into feet", () => {
  assert.equal(toImperial(0), "0' 0.0\"");
  assert.equal(toImperial(12), "1' 0.0\"");
  assert.equal(toImperial(11.96, 0), "1' 0\"");
  assert.equal(toImperial(-13), "−1' 1.0\"");
});

test("formats metric distances using the exact inch to centimeter factor", () => {
  assert.equal(toMetric(0), "0.0 cm");
  assert.equal(toMetric(1), "2.5 cm");
  assert.equal(toMetric(12, 2), "30.48 cm");
});

test("invalid distances format safely and precision is bounded", () => {
  assert.equal(toImperial(Number.NaN), "—");
  assert.equal(toImperial(Number.POSITIVE_INFINITY), "—");
  assert.equal(toImperial(Number.MAX_VALUE), "—");
  assert.equal(toMetric(Number.NaN), "—");
  assert.equal(toImperial(12, 1000), "1' 0.000000\"");
  assert.equal(toMetric(1, -1), "3 cm");
});
