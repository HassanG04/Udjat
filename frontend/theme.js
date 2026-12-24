/* Copyright (c) 2026 Udjat contributors. All rights reserved. */
(() => {
  const preference = window.matchMedia("(prefers-color-scheme: dark)");
  const key = "udjat-theme";
  const root = document.documentElement;
  let theme = null;
  let toggle;
  try {
    const saved = localStorage.getItem(key);
    if (saved === "light" || saved === "dark") theme = saved;
  } catch { /* storage is optional */ }

  function applyTheme() {
    const resolved = theme ?? (preference.matches ? "dark" : "light");
    if (root.dataset.theme !== resolved) {
      root.dataset.theme = resolved;
      window.dispatchEvent(new CustomEvent("udjat-theme", { detail: resolved }));
    }
    if (toggle) {
      const label = resolved === "dark" ? "Switch to light theme" : "Switch to dark theme";
      toggle.setAttribute("aria-label", label);
      toggle.title = label;
    }
  }

  applyTheme();
  preference.addEventListener("change", applyTheme);
  document.addEventListener("DOMContentLoaded", () => {
    toggle = document.querySelector(".theme-toggle");
    applyTheme();
    toggle.addEventListener("click", () => {
      theme = root.dataset.theme === "dark" ? "light" : "dark";
      try { localStorage.setItem(key, theme); } catch { /* storage is optional */ }
      applyTheme();
    });
  });
})();
