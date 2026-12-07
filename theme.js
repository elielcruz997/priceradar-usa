"use strict";
// Theme preference is the only information saved by this module.
(() => {
  const key = "priceradar-theme";
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  let preferred = null;
  try {
    const saved = window.localStorage.getItem(key);
    if (saved === "dark" || saved === "light") preferred = saved;
  } catch { /* Storage may be disabled in private browsing. */ }
  let control;
  function apply() {
    const dark = preferred ? preferred === "dark" : media.matches;
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    if (control) {
      control.setAttribute("aria-pressed", String(dark));
    }
  }
  apply();
  function systemChanged() { if (!preferred) apply(); }
  if (media.addEventListener) media.addEventListener("change", systemChanged);
  else if (media.addListener) media.addListener(systemChanged);
  window.PriceRadarTheme = {
    bind(button) {
      control = button;
      apply();
      control.addEventListener("click", () => {
        preferred = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        try { window.localStorage.setItem(key, preferred); } catch { /* Still apply for this page. */ }
        apply();
      });
    }
  };
})();
