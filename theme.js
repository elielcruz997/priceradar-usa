/* Only a display preference is stored; no shopping or account data. */
(function () {
  "use strict";
  const key = "priceradar-theme-v1";
  const root = document.documentElement;
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  let choice = "system";
  try {
    const saved = window.localStorage.getItem(key);
    if (saved === "dark" || saved === "light") choice = saved;
  } catch (_) {}
  function apply() {
    const effective = choice === "system" ? (media.matches ? "dark" : "light") : choice;
    root.dataset.theme = effective;
    const select = document.getElementById("theme");
    if (select) select.value = choice;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", effective === "dark" ? "#111d31" : "#ffffff");
  }
  function bind() {
    const select = document.getElementById("theme");
    if (!select) return;
    apply();
    select.addEventListener("change", function () {
      const value = select.value;
      if (!["system", "light", "dark"].includes(value)) return;
      choice = value;
      try {
        if (choice === "system") window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, choice);
      } catch (_) {}
      apply();
    });
  }
  apply();
  if (typeof media.addEventListener === "function") media.addEventListener("change", apply);
  else if (typeof media.addListener === "function") media.addListener(apply);
  window.addEventListener("storage", function (event) {
    if (event.key !== key && event.key !== null) return;
    choice = event.newValue === "light" || event.newValue === "dark" ? event.newValue : "system";
    apply();
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind, {once:true});
  else bind();
})();
