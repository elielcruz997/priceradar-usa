"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "theme.js"), "utf8");

function boot({ dark = false, saved = null, blocked = false } = {}) {
  const document = { documentElement: { dataset: {} } };
  const handlers = {};
  const button = {
    attributes: {},
    setAttribute(k,v) { this.attributes[k] = v; },
    addEventListener(event, fn) { handlers[event] = fn; }
  };
  const media = { matches: dark, addEventListener(event, fn) { handlers.system = fn; } };
  const window = {
    matchMedia: () => media,
    localStorage: {
      getItem() { if (blocked) throw Error("blocked"); return saved; },
      setItem(key, value) { if (blocked) throw Error("blocked"); assert.equal(key, "priceradar-theme"); saved = value; }
    }
  };
  vm.runInNewContext(source, { window, document });
  window.PriceRadarTheme.bind(button);
  return {
    theme: () => document.documentElement.dataset.theme,
    pressed: () => button.attributes["aria-pressed"],
    click: () => handlers.click(),
    system(value) { media.matches = value; handlers.system(); },
    saved: () => saved
  };
}
test("follows system until a manual preference is selected", () => {
  const app = boot({ dark: true });
  assert.equal(app.theme(), "dark");
  assert.equal(app.pressed(), "true");
  app.system(false);
  assert.equal(app.theme(), "light");
  app.click();
  assert.equal(app.theme(), "dark");
  assert.equal(app.saved(), "dark");
  app.system(false);
  assert.equal(app.theme(), "dark");
  app.click();
  assert.equal(app.pressed(), "false");
  assert.equal(app.saved(), "light");
});
test("saved preference wins on reload", () => {
  assert.equal(boot({ dark: true, saved: "light" }).theme(), "light");
  assert.equal(boot({ dark: false, saved: "dark" }).theme(), "dark");
  assert.equal(boot({ dark: true, saved: "invalid" }).theme(), "dark");
});
test("storage failure does not break the page or toggle", () => {
  const app = boot({ blocked: true });
  app.click();
  assert.equal(app.theme(), "dark");
  assert.equal(app.pressed(), "true");
});
