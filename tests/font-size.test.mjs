import assert from "node:assert/strict";
import test from "node:test";
import { FONT_SIZES, normalizeFontSize } from "../src/fontSize.ts";

test("provides text-only reading size choices", () => {
  assert.deepEqual(FONT_SIZES, ["standard", "comfortable", "large"]);
});

test("preserves supported reading size preferences", () => {
  assert.equal(normalizeFontSize("standard"), "standard");
  assert.equal(normalizeFontSize("comfortable"), "comfortable");
  assert.equal(normalizeFontSize("large"), "large");
});

test("migrates the former small size and unknown values to standard", () => {
  assert.equal(normalizeFontSize("small"), "standard");
  assert.equal(normalizeFontSize("oversized"), "standard");
  assert.equal(normalizeFontSize(null), "standard");
});
