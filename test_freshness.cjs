"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const now = Date.parse("2026-01-02T12:00:00Z");
for (const path of ["live.js", "hosted.js"]) {
  const source = fs.readFileSync(path, "utf8");
  const end = source.indexOf("function el(tag, value, className)");
  assert.ok(end > 0, path + " helper boundary");
  const labels = vm.runInNewContext(source.slice(0, end) + "\n freshnessLabels");
  const offer = (observed_at, provider = "ebay") => ({observed_at, provider});
  const check = (value, expected, length) => {
    const result = labels(value, now);
    assert.equal(result[0], expected, path);
    assert.equal(result.length, length, path);
    if (length === 2) assert.match(result[1], /^Checked /);
  };
  check(offer("2026-01-02T12:00:00Z"), "Observed within 24 hours — confirm with retailer", 2);
  check(offer("2026-01-01T12:00:00.001Z"), "Observed within 24 hours — confirm with retailer", 2);
  check(offer("2026-01-01T12:00:00Z"), "Older observation (24+ hours) — confirm with retailer", 2);
  for (const value of [undefined, null, "", "invalid", 0, "2026-01-02T12:00:00.001Z"]) {
    check(offer(value), "Price check time unknown", 1);
  }
  check(offer("2026-01-02T12:00:00Z", "DEMO"), "Fictional demo price", 1);
  check(offer(undefined, "demo"), "Fictional demo price", 1);
  assert.match(source, /for \(const label of freshnessLabels\(offer\)\)/);
}
console.log("Freshness labels passed for both search interfaces");
