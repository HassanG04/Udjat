(() => {
  const preference = window.matchMedia("(prefers-color-scheme: dark)");
  const key = "udjat-theme";
  let theme = "system";
  try { theme = localStorage.getItem(key) || "system"; } catch { /* storage is optional */ }
  if (!["system", "light", "dark"].includes(theme)) theme = "system";

  function applyTheme() {
    const resolved = theme === "system" ? (preference.matches ? "dark" : "light") : theme;
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themePreference = theme;
    window.dispatchEvent(new CustomEvent("udjat-theme", { detail: resolved }));
  }

  applyTheme();
  preference.addEventListener("change", applyTheme);
  document.addEventListener("DOMContentLoaded", () => {
    const control = document.getElementById("theme");
    control.value = theme;
    control.addEventListener("change", () => {
      theme = control.value;
      try { localStorage.setItem(key, theme); } catch { /* storage is optional */ }
      applyTheme();
    });
  });
})();
